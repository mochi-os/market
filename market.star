# Mochi Market: Stateless proxy to the Comptroller
# Copyright © 2026 Mochisoft OÜ
# SPDX-License-Identifier: AGPL-3.0-only
# This file is part of Mochi, licensed under the GNU AGPL v3 with the
# Mochi Application Interface Exception - see license.txt and license-exception.md.

# Comptroller entity ID. A self-hosted instance that runs its own marketplace
# edits this.
# private-entity-ok: the address the market reaches the marketplace at
COMPTROLLER = "1sfEACmTnQhBVgquGhaCs8Jw4SXKF9XY2apnUwJ63duq2QSxh5"

# comptroller() -> entity: the Comptroller the market talks to: COMPTROLLER,
# or on a development server the one a test sets ("comptroller", read through
# mochi.development.value), so a flow stands one in without rewriting this
# file. A core from before the API answers COMPTROLLER.
def comptroller():
    return mochi.development.value("comptroller", COMPTROLLER) if hasattr(mochi, "development") else COMPTROLLER

# development(name, default) -> value: what a test sets for name on a
# development server (mochi.development.value), default everywhere else and on
# a core from before it: "photos/slow" (the seconds a photo's relay is taken to
# have asked the Comptroller before it did, as one whose client took that long
# over the body) and "photos/missed" (a relay finds no copy though one is kept,
# as one that looked before the copy was).
def development(name, default):
    return mochi.development.value(name, default) if hasattr(mochi, "development") else default

# Send a notification through the user's notifications app (mirrors forums/wikis
# notify()). Callers pass a stable `event_id` so retried deliveries of the same
# event coalesce.
def notify(topic, object="", title="", body="", url="", event_id=""):
    mochi.service.call("notifications", "send", topic, object, title, body, url, mochi.app.label("notifications.topic." + topic.replace("/", ".")), "", "", None, event_id)

# Resolve ICU arguments that are themselves label keys. Free-text arguments
# never start with these prefixes, so user-supplied values pass through
# untouched.
_ARG_KEY_PREFIXES = ("fields.", "errors.", "labels.")

def _resolve_args(args):
    if type(args) != "dict":
        return {}
    out = {}
    for key, value in args.items():
        if type(value) == "string" and value.startswith(_ARG_KEY_PREFIXES):
            out[key] = mochi.app.label(value)
        else:
            out[key] = value
    return out


def _check_status(a, s, event):
    r = s.read()
    if not r:
        a.error.label(502, "errors.no_response_from_comptroller", event=event)
        return False
    # Skip P2P protocol ACK messages if present
    while r.get("type") == "ack":
        r = s.read()
        if not r:
            a.error.label(502, "errors.comptroller_timed_out", event=event)
            return False
    status = r.get("status", "500")
    if status != "200":
        code = _status_code(status)
        if r.get("transport"):
            # core's own error segment: its "error" is prose, not a label key.
            mochi.log.info("Comptroller %s failed before answering: %s", event, r.get("error", ""))
            a.error.label(_status_code(r.get("code", code)), "errors.comptroller_request_failed", event=event)
        elif "error" in r:
            # Comptroller errors carry a label key plus ICU args; an arg may
            # itself be a label key (a field name), so resolve those too.
            a.error.label(code, r["error"], **_resolve_args(r.get("args", {})))
        else:
            a.error.label(code, "errors.comptroller_request_failed", event=event)
        return False
    return True

# Open a P2P stream to the Comptroller, read the status message, and return the
# stream on success. anonymous sends no identity, for a read that must answer
# what any visitor sees.
def comptroller_stream(a, event, params, anonymous=False):
    s = mochi.remote.stream(comptroller(), "market", event, params, anonymous=anonymous)
    if not s:
        a.error.label(502, "errors.comptroller_is_not_available")
        return None
    if not _check_status(a, s, event):
        return None
    return s

# The Comptroller's answer to `event`, or None when it is unreachable or
# refuses: for a caller with a fallback of its own, so a failure is logged
# rather than answered to the browser as comptroller_stream does.
def comptroller_ask(event, params):
    s = mochi.remote.stream(comptroller(), "market", event, params)
    if not s:
        return None
    r = s.read()
    # Skip P2P protocol ACK messages if present
    while r and r.get("type") == "ack":
        r = s.read()
    if not r or r.get("status", "500") != "200":
        mochi.log.debug("Comptroller %s did not answer: %s", event, r.get("error", "") if r else "no response")
        return None
    answer = s.read()
    # A 200 status frame followed by core's error segment is a failed request.
    if type(answer) == "dict" and answer.get("transport"):
        mochi.log.debug("Comptroller %s failed after its status frame: %s", event, answer.get("error", ""))
        return None
    return answer

# Open a P2P stream to the Comptroller, send the file uploaded in `field` as its
# body without reading it into memory, then read the status message. The
# Comptroller may refuse before reading the file, and the write then answers
# False: the status is read either way, so the seller sees why.
def comptroller_upload(a, event, params, field):
    s = mochi.remote.stream(comptroller(), "market", event, params)
    if not s:
        a.error.label(502, "errors.comptroller_is_not_available")
        return None
    written = s.write.upload(field)
    if not _check_status(a, s, event):
        return None
    if written == False:
        # Accepted, though the Comptroller stopped taking the file part way.
        a.error.label(502, "errors.comptroller_request_failed", event=event)
        return None
    return s

# Build params dict from HTTP form/query inputs, skipping None values
def forward(a, fields):
    params = {}
    for field in fields:
        value = a.input(field)
        if value != None:
            params[field] = value
    return params

# comptroller_answer(a, s, event) -> any: The body that follows a 200 status on
# s, or None once the request has failed, its error written to a. A success
# always carries a body - the Comptroller sends {"ok": True} when it has nothing
# to say - so a stream that ends after its status is a failed request, which
# reached the page as a 200 with no data. core answers a handler that failed
# after its status with an error segment in place of the body: a failed request
# too, not data for the browser.
def comptroller_answer(a, s, event):
    answer = s.read()
    if answer == None:
        a.error.label(502, "errors.no_response_from_comptroller", event=event)
        return None
    if type(answer) == "dict" and answer.get("transport"):
        mochi.log.info("Comptroller %s failed after its status frame: %s", event, answer.get("error", ""))
        a.error.label(_status_code(answer.get("code", "500")), "errors.comptroller_request_failed", event=event)
        return None
    return answer

# Wrap a Comptroller event as a JSON-style HTTP action: returns {"data": ...} or None on error
def proxy(a, event, params):
    s = comptroller_stream(a, event, params)
    if not s:
        return
    payload = comptroller_answer(a, s, event)
    if payload == None:
        return
    return {"data": disputes_resolve(payload)}

# An error status the Comptroller or core sent, as an HTTP code this app can
# answer with. A malformed one must fail as a clean 502, not crash int() into
# a 500: isdigit() alone accepts Unicode digit forms that int() rejects, and
# anything outside the error range is not a status this can pass on either.
def _status_code(status):
    status_string = str(status)
    code = int(status_string) if mochi.text.valid(status_string, "integer") else 502
    if code < 400 or code > 599:
        code = 502
    return code

# The Comptroller stores a dispute's resolution as a label key when it wrote
# the outcome itself (a seller refund, a Stripe ruling), so every viewer reads
# it in their own language rather than in whichever English the handler had.
# Staff-written free text carries no prefix and passes through untouched.
def disputes_resolve(data):
    if type(data) != "dict":
        return data
    for key in ("dispute", "disputes"):
        value = data.get(key)
        rows = value if type(value) == "list" else ([value] if type(value) == "dict" else [])
        for row in rows:
            resolution = row.get("resolution", "")
            if type(resolution) == "string" and resolution.startswith("labels."):
                row["resolution"] = mochi.app.label(resolution)
    return data

# ---- Person asset proxy (avatar, banner, favicon, style) ----

# `information` is deliberately absent. It carries the person's own privacy
# setting - people.star rebuilds the dict without it on its own public route for
# exactly that reason - and no client here asks for it: this app's SPA uses only
# avatar and style. A public route should not relay a payload built for a
# different audience.
_PERSON_ASSETS = ("avatar", "banner", "favicon", "style")

def action_user_asset(a):
    asset = a.input("asset")
    if asset not in _PERSON_ASSETS:
        a.error.label(404, "errors.unknown_asset")
        return
    # attachment-ok: deliberately public: a seller's avatar and style show on every listing, to anyone
    return asset_serve(a, a.input("user") or "", "people", asset, public=True)

# ---- Accounts ----

# Get the caller's own account details (Stripe id, address, onboarding). Not
# public: the Comptroller answers accounts/get with no id for the sender, and
# an anonymous request reaches it with no sender, so only a signed-in caller
# has a record to read.
def action_accounts_get(a):
    return proxy(a, "accounts/get", forward(a, ["id"]))

# Public profile read: what any visitor sees, the caller's own profile
# included. Asked with no sender, since the Comptroller answers the private
# record, with no listings or sales, to a sender asking for their own id. The
# fields are whitelisted all the same, so nothing private passes should an
# answer carry it.
def action_accounts_profile(a):
    id = a.input("id")
    if not id:
        a.error.label(400, "errors.account_id_required")
        return
    s = comptroller_stream(a, "accounts/get", {"id": id}, anonymous=True)
    if not s:
        return
    account = comptroller_answer(a, s, "accounts/get")
    if account == None:
        return
    return {"data": {
        "id": account.get("id"),
        "fingerprint": account.get("fingerprint"),
        "name": account.get("name"),
        "biography": account.get("biography"),
        "business": account.get("business"),
        "company": account.get("company"),
        "location": account.get("location"),
        "seller": account.get("seller"),
        "status": account.get("status"),
        "verified": account.get("verified"),
        "rating": account.get("rating"),
        "reviews": account.get("reviews"),
        "sales": account.get("sales"),
        "created": account.get("created"),
        "listings": account.get("listings"),
    }}

# Update account profile
def action_accounts_update(a):
    return proxy(a, "accounts/update", forward(a, [
        "biography", "location", "business", "company", "vat",
        "address_name", "address_line1", "address_line2", "address_city",
        "address_region", "address_postcode", "address_country"]))

# Activate seller account
def action_accounts_activate(a):
    return proxy(a, "accounts/activate", forward(a, ["return_url"]))

# Start Stripe onboarding — returns an OAuth authorize URL the browser should
# navigate to. The raw off-origin URL stays as "url" for non-shell clients
# (Android opens it directly); web reaches it via the same-origin "redirect"
# path, since the shell won't send the top window to an off-origin URL.
def action_accounts_stripe_onboarding(a):
    result = proxy(a, "accounts/stripe/onboarding", forward(a, ["return_url", "client_platform"]))
    _attach_redirect(a, result, "url", "redirect")
    return result

# The app half of an app-platform ceremony: the Comptroller's redirect, where
# Stripe returns the browser, hands its state to the page or the app scheme,
# and the client presents it here with its own token, so the Comptroller sees
# the seller as the signed sender. Stripe's code never leaves the Comptroller,
# which spends the one it stored against the state.
def action_accounts_stripe_oauth_complete(a):
    return proxy(a, "accounts/stripe/oauth/exchange", forward(a, ["state", "error", "error_description"]))

# Redirect rows: the shell only lets the top window navigate same-origin, so
# off-origin Stripe hops go through a same-origin path backed by a row only this
# backend creates. _redirect_url_allowed accepts only an HTTPS stripe.com host;
# backslash acts as '/' and tab/newline/return are stripped by browsers, so all
# are rejected.
_HOST_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789.-"
_DIGITS = "0123456789"

def _redirect_url_allowed(url):
    if type(url) != "string":
        return False
    for bad in ["\\", " ", "\t", "\n", "\r"]:
        if bad in url:
            return False
    if url[:8].lower() != "https://":
        return False
    authority = url[8:]
    for delimiter in ["/", "?", "#"]:
        cut = authority.find(delimiter)
        if cut >= 0:
            authority = authority[:cut]
    # No userinfo, ever, and check it BEFORE the port: 'stripe.com:443@evil.com'
    # is userinfo 'stripe.com:443' with host evil.com to a browser, so stripping
    # at the first colon first would validate the wrong side of the '@'.
    if "@" in authority:
        return False
    # Optional port, digits only.
    colon = authority.find(":")
    if colon >= 0:
        port = authority[colon + 1:]
        authority = authority[:colon]
        if port == "":
            return False
        for i in range(len(port)):
            if port[i] not in _DIGITS:
                return False
    host = authority.lower()
    if host == "":
        return False
    for i in range(len(host)):
        if host[i] not in _HOST_CHARS:
            return False
    return host == "stripe.com" or host.endswith(".stripe.com")

def stash_redirect(a, url):
    if not _redirect_url_allowed(url):
        mochi.log.debug("market: refusing to stash non-Stripe redirect url")
        return None
    id = mochi.uid()
    user = a.user.identity.id if a.user else ""
    current = mochi.time.now()
    # Bound the table — drop abandoned entries older than an hour regardless
    # of owner (a user who never returns would otherwise leave rows forever;
    # action_redirect re-checks the user on use).
    mochi.db.execute("delete from redirect where created < ?", current - 3600)
    mochi.db.execute("insert into redirect ( id, user, url, created ) values ( ?, ?, ?, ? )", id, user, url, current)
    # Core serves /-/redirect top-level (the shell's resource exemption), so
    # the 302 escapes the sandboxed iframe that Stripe refuses to be framed in.
    return "/market/-/redirect?id=" + id

_UNRESERVED = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"
_HEX = "0123456789ABCDEF"

# Percent-encode every byte outside the RFC 3986 unreserved set, so a value
# survives a query string or an RFC 5987 header parameter unchanged.
def _percent_encode(value):
    out = ""
    for byte in str(value).elem_ords():
        character = chr(byte)
        if byte < 128 and character in _UNRESERVED:
            out += character
        else:
            out += "%" + _HEX[byte // 16] + _HEX[byte % 16]
    return out

# Content-Disposition for a seller-chosen filename. HTTP/1 headers carry only
# ASCII, so the quoted form holds an ASCII fallback and filename* carries the
# real name percent-encoded as UTF-8 (RFC 5987), which browsers prefer. Quotes,
# backslashes and CR/LF are stripped from the fallback: any of them would let
# the name smuggle a second parameter or end the quoted string early.
def _content_disposition(filename):
    ascii = ""
    for byte in filename.elem_ords():
        if byte >= 32 and byte < 127 and chr(byte) not in '"\\':
            ascii += chr(byte)
    if not ascii and not filename:
        return ""
    return 'attachment; filename="' + (ascii or "download") + "\"; filename*=UTF-8''" + _percent_encode(filename)

# Replace an off-origin url in a proxied response with a same-origin redirect
# path. Web navigates to the vetted path; the raw url stays for non-shell
# clients, which open it directly. A url the allowlist rejects is cleared from
# both fields: a client opening it directly has no allowlist of its own, and an
# Android CustomTabsIntent degrades to ACTION_VIEW, which would hand a non-http
# scheme to whatever app claims it.
def _attach_redirect(a, result, source, destination):
    if not result:
        return
    data = result.get("data")
    if type(data) != "dict":
        return
    url = data.get(source)
    if not url:
        return
    path = stash_redirect(a, url)
    if not path:
        data[source] = ""
        return
    data[destination] = path

# One-shot same-origin redirect to a server-vetted external URL. Runs as a
# top-level navigation (the shell sent the top window here), so the 302 escapes
# to the external destination with no iframe/X-Frame-Options in the way.
def action_redirect(a):
    if not a.user:
        a.error.label(401, "errors.not_logged_in")
        return
    id = a.input("id", "")
    if not id:
        a.error.label(404, "errors.not_found")
        return
    row = mochi.db.row("select url from redirect where id = ? and user = ?", id, a.user.identity.id)
    if not row:
        a.error.label(404, "errors.not_found")
        return
    # Consume the row (one-shot) before deciding, then re-validate the stored URL
    # as a backstop — a stash-time reject means the row should never exist.
    mochi.db.execute("delete from redirect where id = ?", id)
    if not _redirect_url_allowed(row["url"]):
        a.error.label(404, "errors.not_found")
        return
    a.redirect(row["url"])

# Check Stripe onboarding status
def action_accounts_stripe_status(a):
    return proxy(a, "accounts/stripe/status", {})

# Public fee disclosure (platform percentage + per-currency Stripe minimums and
# chargeback fees). No auth required so the SPA can show fees pre-onboarding.
def action_accounts_fees(a):
    return proxy(a, "accounts/fees", {})

# ---- Categories ----

# List all categories
def action_categories_list(a):
    return proxy(a, "categories/list", {})

# ---- Listings ----

# Create a new listing (tags arrives as JSON string from browser)
def action_listings_create(a):
    params = forward(a, [
        "title", "description", "category", "condition", "type", "pricing",
        "price", "currency", "interval", "pickup", "shipping", "location",
        "information", "quantity"])
    tags = a.input("tags")
    if tags != None:
        # Tolerate a malformed tags payload rather than 500: json.decode raises
        # without the default arg, so decode with a None fallback and skip the
        # field if it is not valid JSON (optional metadata).
        decoded = json.decode(tags, None)
        if decoded != None:
            params["tags"] = decoded
    return proxy(a, "listings/create", params)

# Update a listing (tags arrives as JSON string from browser)
def action_listings_update(a):
    params = forward(a, [
        "id", "title", "description", "category", "condition", "type", "pricing",
        "price", "currency", "interval", "pickup", "shipping", "location",
        "information", "quantity"])
    tags = a.input("tags")
    if tags != None:
        # Tolerate a malformed tags payload rather than 500 (see listings/create).
        decoded = json.decode(tags, None)
        if decoded != None:
            params["tags"] = decoded
    return proxy(a, "listings/update", params)

# Delete a listing
def action_listings_delete(a):
    return proxy(a, "listings/delete", forward(a, ["id"]))

# Preview the side-effects of removing a listing so the confirmation dialog can
# adapt.
def action_listings_removal_check(a):
    return proxy(a, "listings/removal/check", forward(a, ["id"]))

# Publish a listing: live on the market. It goes to the seller's accounts on
# other networks when the seller shares it.
def action_listings_publish(a):
    return proxy(a, "listings/publish", forward(a, [
        "id", "reserve", "instant", "opens", "closes", "extend", "extension"]))

# Relist: duplicate a listing as a new draft
def action_listings_relist(a):
    return proxy(a, "listings/relist", forward(a, ["id"]))

# Search listings
def action_listings_search(a):
    return proxy(a, "listings/search", forward(a, [
        "query", "category", "type", "condition", "pricing", "currency", "min", "max",
        "delivery", "location", "sort", "page", "limit", "after"]))

# Authenticated variants: the Comptroller's public events ignore the sender (an
# anonymous request reaches it with none), so only these viewer events, which
# require one, return personalisation (my_order / my_reservation /
# my_subscription, seller-only fields).
def action_listings_viewer_search(a):
    return proxy(a, "listings/viewer/search", forward(a, [
        "query", "category", "type", "condition", "pricing", "currency", "min", "max",
        "delivery", "location", "sort", "page", "limit", "after"]))

def action_listings_viewer_get(a):
    return proxy(a, "listings/viewer/get", forward(a, ["id"]))

# The current card of each listing in ids (a JSON list, at most 100) the caller
# can still open, as search cards; one gone - removed, held, unknown - is left
# out, for a client to drop from what it remembers.
def action_listings_viewer_batch(a):
    ids = json.decode(a.input("ids", ""), None)
    if type(ids) not in ("list", "tuple"):
        a.error.label(400, "errors.listing_id_required")
        return
    return proxy(a, "listings/viewer/batch", {"ids": [str(id) for id in ids[:100]]})

# Get a single listing
def action_listings_get(a):
    return proxy(a, "listings/get", forward(a, ["id"]))

# Get own listings
def action_listings_mine(a):
    return proxy(a, "listings/mine", forward(a, ["status", "query", "page", "limit", "after"]))

# ---- Shipping ----

# The regions a shipping option may name: country codes, and group codes
# with the countries each covers
def action_shipping_regions(a):
    return proxy(a, "shipping/regions", {})

# Set shipping options (options arrives as JSON string from browser)
def action_shipping_set(a):
    params = forward(a, ["listing", "options"])
    return proxy(a, "shipping/set", params)

# ---- Photos ----

# Upload a listing photo via stream to Comptroller
def action_photos_upload(a):
    files = a.files("file")
    if not files:
        a.error.label(400, "errors.no_file_uploaded")
        return
    file = files[0]
    listing = a.input("listing")
    if not listing:
        a.error.label(400, "errors.listing_required")
        return

    s = comptroller_upload(a, "photos/upload", {
        "listing": listing,
        "filename": file["name"],
        "mime": file["content_type"],
        "size": file["size"],
    }, "file")
    if not s:
        return
    answer = comptroller_answer(a, s, "photos/upload")
    if answer == None:
        return
    return {"data": answer}

# List photos for a listing
def action_photos_list(a):
    return proxy(a, "photos/list", forward(a, ["listing"]))

# Delete a photo
def action_photos_delete(a):
    return proxy(a, "photos/delete", forward(a, ["id"]))

# Reorder photos (ids arrives as JSON string from browser)
def action_photos_reorder(a):
    params = forward(a, ["listing"])
    ids = a.input("ids")
    if ids != None:
        # Decode with a None fallback so a malformed payload is a clean 400, not
        # a 500 (json.decode raises without the default arg).
        decoded = json.decode(ids, None)
        if decoded == None:
            a.error.label(400, "errors.photo_ids_required_as_list")
            return
        params["ids"] = decoded
    return proxy(a, "photos/reorder", params)

# Stream a photo from the Comptroller via P2P. The browser hits the local
# Mochi server, which proxies to the Comptroller — never crosses origin. Public
# variants serve publicly-visible listings' photos (used by <img> tags and
# anonymous browsing).
def action_photo_get(a):
    return _proxy_photo(a, "")

def action_photo_thumbnail(a):
    return _proxy_photo(a, "thumbnail")

def action_photo_preview(a):
    return _proxy_photo(a, "preview")

# Card-sized: listing tiles ask for this rather than the 1280 pixel preview,
# which for a PNG photo is a megabyte or more per card.
def action_photo_medium(a):
    return _proxy_photo(a, "medium")

# Authenticated variants for the seller's editor and staff: the owned photo
# events show draft and moderation-held listings. An <img> cannot send the app
# JWT, so the editor fetches these as blobs.
def action_photo_owned_get(a):
    return _proxy_photo(a, "", "photos/owned/get", "private, max-age=60")

def action_photo_owned_thumbnail(a):
    return _proxy_photo(a, "thumbnail", "photos/owned/get", "private, max-age=60")

def action_photo_owned_preview(a):
    return _proxy_photo(a, "preview", "photos/owned/get", "private, max-age=60")

def action_photos_owned_list(a):
    return proxy(a, "photos/owned/list", forward(a, ["listing"]))

# How long a public photo is answered from cache space, in seconds, and the
# longest a browser or shared cache is told to keep it. The Comptroller tells
# market nothing when a listing leaves the market - removed, held by
# moderation, its seller suspended - so a photo it has stopped answering is
# shown for at most this long after it was last asked and answered. A test on a
# development server sets another as "photos/lifetime" (mochi.development.value).
PHOTO_LIFETIME = 300

# The largest photo relayed, which bounds what a peer can send through a public
# route. The same as asset_serve's largest slot and the Comptroller's own limit
# on a photo.
PHOTO_MAXIMUM = 10 * 1024 * 1024

# The variants a Comptroller names as served, "" being the original.
PHOTO_VARIANTS = ("", "thumbnail", "medium", "preview")

# How many seconds are left of the lifetime of a photo the Comptroller was asked
# for at asked. It runs from the asking, not from when the photo had been
# relayed and kept: a client that takes its time over the body does not put off
# when the Comptroller is asked again. 0 for anything but a time - a record kept
# before records were stamped holds none - and for one still to come, as a
# clock put back leaves.
def _photo_left(asked):
    if type(asked) != "int":
        return 0
    lifetime = mochi.development.value("photos/lifetime", PHOTO_LIFETIME) if hasattr(mochi, "development") else PHOTO_LIFETIME
    age = mochi.time.now() - asked
    if age < 0 or age >= lifetime:
        return 0
    return lifetime - age

# The validator a photo's bytes are sent with, or None: its id, the variant
# served and its size. The bytes of an id and variant do not change, so it stays
# the same however often the copy here is refilled, and a browser's copy is
# revalidated rather than downloaded again; the size changes it should a variant
# come to be rendered differently. A Comptroller that declares no size gets
# none: a body cut short would pass for whole, and a browser would revalidate to
# it for as long as it held it.
def _photo_tag(photo, variant, size):
    if size < 0 or variant not in PHOTO_VARIANTS:
        return None
    return '"' + photo + "-" + (variant or "original") + "-" + str(size) + '"'

# What the Comptroller says of a file - a photo, a digital asset - ahead of its
# bytes: {} when it says nothing this can read.
def _file_metadata(s):
    metadata = s.read()
    return metadata if type(metadata) == "dict" else {}

# The size the Comptroller declares a file to be, which core then holds its
# relay to: one that ends short or runs on fails the transfer. -1 for an older
# Comptroller, which declares none; None for one declared as anything but a
# whole number of bytes, which an older Comptroller answers for a file already
# gone: no file to relay, and nothing to keep.
def _file_size(metadata):
    if "size" not in metadata:
        return -1
    size = metadata["size"]
    return size if type(size) == "int" and size >= 0 else None

# Answer a file the Comptroller did not send as a failed request. A status frame
# that says 200 can be followed by core's own error segment, or by nothing, when
# the Comptroller fails after it.
def _file_refuse(a, s, event, metadata):
    s.close()
    mochi.log.info("Comptroller %s answered no file: %s", event, metadata.get("error", ""))
    a.error.label(502, "errors.comptroller_request_failed", event=event)

def _proxy_photo(a, variant, event="photos/get", cache=None):
    photo_id = a.input("id")
    if not photo_id:
        a.error.label(400, "errors.photo_id_required")
        return
    # A public photo is the same whoever asks, so it is kept in cache space
    # under its id and the variant asked for, and only a miss asks the
    # Comptroller: in the caller's storage, or for an anonymous caller in the
    # app's anonymous folder, which every anonymous request shares. An owned
    # photo is answered for its seller and staff alone, and is never kept.
    name = "photos/" + photo_id + "/" + (variant or "original")
    record = name + ".json"
    cached = event == "photos/get" and mochi.text.valid(record, "filepath")
    if cached:
        kept = json.decode(str(mochi.cache.read(record) or ""), None)
        left = _photo_left(kept.get("asked")) if type(kept) == "dict" else 0
        # The size guards against bytes a concurrent relay replaced.
        if left > 0 and not development("photos/missed", False) and type(kept.get("type")) == "string" and mochi.cache.size(name) == kept.get("size"):
            # What is left of the copy's lifetime, so a browser's copy expires
            # when this one does rather than a whole lifetime after it.
            a.header("Cache-Control", "public, max-age=" + str(left))
            a.header("Content-Type", kept["type"])
            # The validator it was relayed with, so a browser's copy from the
            # relay is answered 304 here and one from here by a later relay.
            if type(kept.get("tag")) == "string":
                a.header("ETag", kept["tag"])
            if a.write.cache(name, kept["type"]):
                return
            # Gone since it was measured: the headers are taken back for
            # whatever answers instead.
            for header in ("Cache-Control", "Content-Type", "ETag"):
                a.header(header, "")
    # Taken before the Comptroller is asked: it vouches for the photo as of
    # then, however long the answer takes to come and to be relayed.
    asked = mochi.time.now() - development("photos/slow", 0)
    # The thumbnail flag mirrors the variant for Comptroller versions that
    # predate the variant field.
    s = comptroller_stream(a, event, {"id": photo_id, "variant": variant, "thumbnail": variant == "thumbnail"})
    if not s:
        _photo_release(cached, name, record)
        return
    metadata = _file_metadata(s)
    # A Comptroller that cannot render a medium answers the original under its
    # name, a megabyte where a card wants kilobytes; one that names what it
    # served says so, and one before that names nothing. Either way the card
    # takes the preview instead, and the preview is what is kept for it.
    if variant == "medium" and metadata.get("variant") not in ("medium", "preview"):
        s.close()
        s = comptroller_stream(a, event, {"id": photo_id, "variant": "preview", "thumbnail": False})
        if not s:
            _photo_release(cached, name, record)
            return
        metadata = _file_metadata(s)
    content = metadata.get("content_type")
    size = _file_size(metadata)
    # An answer naming no content type, or a size that is none, is no photo to
    # relay and keep. A body declared past the cap is refused here too, before
    # anything is written, rather than cut off part way.
    if type(content) != "string" or size == None or size > PHOTO_MAXIMUM:
        _photo_release(cached, name, record)
        _file_refuse(a, s, event, metadata)
        return
    a.header("Cache-Control", cache or "public, max-age=" + str(_photo_left(asked)))
    a.header("Content-Type", content)
    if not cached:
        a.write.stream(s, maximum=PHOTO_MAXIMUM, size=size)
        return
    # Set only now that the Comptroller has answered for this caller: core
    # answers a browser that holds these bytes 304, and keeps the body all the
    # same.
    tag = _photo_tag(photo_id, metadata.get("variant"), size)
    if tag:
        a.header("ETag", tag)
    # Kept on the way through: core moves the copy into place only once the
    # body has arrived whole, so a relay cut short is never a hit. The record
    # follows.
    a.write.stream(s, maximum=PHOTO_MAXIMUM, cache=name, size=size)
    written = mochi.cache.size(name)
    if written == None:
        return
    # A relay whose body was not kept, leaving an earlier copy of another size
    # in place, keeps nothing.
    if size >= 0 and written != size:
        _photo_release(cached, name, record)
        return
    # A relay that outlived the lifetime - the client took that long over the
    # body - writes no record, and lets its bytes go only where no record still
    # fresh stands: a quicker relay, asked for since, keeps the same photo under
    # the same name, and readers judge its record by when it was asked.
    if _photo_left(asked) == 0:
        current = json.decode(str(mochi.cache.read(record) or ""), None)
        if type(current) != "dict" or _photo_left(current.get("asked")) == 0:
            _photo_release(cached, name, record)
        return
    kept = {"type": content, "size": written, "asked": asked}
    if tag:
        kept["tag"] = tag
    mochi.cache.write(record, json.encode(kept))

# A photo the Comptroller no longer answers is let go from cache space rather
# than left for eviction: past its lifetime it is never served again, so there
# is nothing to hold it for.
def _photo_release(cached, name, record):
    if cached:
        mochi.cache.delete(record)
        mochi.cache.delete(name)

# ---- Assets ----

# Upload a digital asset file via stream to Comptroller. Streamed from the
# request, so a file above what a.file reads into memory reaches the
# Comptroller, which refuses one above its own maximum with a label naming it.
def action_assets_upload(a):
    files = a.files("file")
    if not files:
        a.error.label(400, "errors.no_file_uploaded")
        return
    file = files[0]
    listing = a.input("listing")
    if not listing:
        a.error.label(400, "errors.listing_required")
        return

    s = comptroller_upload(a, "assets/upload", {
        "listing": listing,
        "filename": file["name"],
        "mime": file["content_type"],
        "size": file["size"],
    }, "file")
    if not s:
        return
    answer = comptroller_answer(a, s, "assets/upload")
    if answer == None:
        return
    return {"data": answer}

# Add an external URL asset
def action_assets_external(a):
    return proxy(a, "assets/external", forward(a, ["listing", "filename", "mime", "reference"]))

# Remove an asset
def action_assets_remove(a):
    return proxy(a, "assets/remove", forward(a, ["id"]))

# Reorder assets (ids arrives as JSON string from browser)
def action_assets_reorder(a):
    params = forward(a, ["listing"])
    ids = a.input("ids")
    if ids != None:
        # Decode with a None fallback so a malformed payload is a clean 400, not
        # a 500 (json.decode raises without the default arg).
        decoded = json.decode(ids, None)
        if decoded == None:
            a.error.label(400, "errors.asset_ids_required_as_list")
            return
        params["ids"] = decoded
    return proxy(a, "assets/reorder", params)

# The largest digital asset relayed: the Comptroller's own limit on one. An
# uncapped relay lets a hostile or broken peer stream without end into a buyer's
# request.
ASSET_MAXIMUM = 100 * 1024 * 1024

# Download a digital asset (streams file from Comptroller to browser)
def action_assets_download(a):
    event = "assets/download"
    s = comptroller_stream(a, event, forward(a, ["id"]))
    if not s:
        return
    metadata = _file_metadata(s)
    if metadata.get("hosting") == "external":
        return {"data": metadata}
    # Mochi-hosted: set headers and pipe file bytes to browser. An answer with
    # no asset naming its type, or a size that is none, is no file: relayed,
    # what follows it - nothing, or core's own error - would be saved as the
    # purchase. An asset uploaded with no type names an empty one.
    asset = metadata.get("asset")
    size = _file_size(metadata)
    if type(asset) != "dict" or type(asset.get("mime")) != "string" or size == None or size > ASSET_MAXIMUM:
        _file_refuse(a, s, event, metadata)
        return
    if asset["mime"]:
        a.header("Content-Type", asset["mime"])
    if asset.get("filename"):
        disposition = _content_disposition(asset["filename"])
        if disposition:
            a.header("Content-Disposition", disposition)
    # Held to the size declared, so a download cut short fails rather than
    # being saved as the whole file.
    a.write.stream(s, maximum=ASSET_MAXIMUM, size=size)

# ---- Bids ----

# Place a bid
def action_bids_place(a):
    return proxy(a, "bids/place", forward(a, ["auction", "amount", "ceiling"]))

# Get own bids
def action_bids_mine(a):
    return proxy(a, "bids/mine", forward(a, ["status", "page", "limit", "after"]))

# ---- Orders ----

# Create an order
def action_orders_create(a):
    result = proxy(a, "orders/create", forward(a, [
        "listing", "delivery", "option", "amount",
        "address_name", "address_line1", "address_line2", "address_city",
        "address_region", "address_postcode", "address_country",
        "success_url", "cancel_url", "client_platform"]))
    _attach_redirect(a, result, "checkout_url", "checkout")
    return result

# Create an order from auction win
def action_orders_auction(a):
    result = proxy(a, "orders/auction", forward(a, [
        "listing", "delivery", "option",
        "address_name", "address_line1", "address_line2", "address_city",
        "address_region", "address_postcode", "address_country",
        "success_url", "cancel_url", "client_platform"]))
    _attach_redirect(a, result, "checkout_url", "checkout")
    return result

# Get purchases
def action_orders_purchases(a):
    return proxy(a, "orders/purchases", forward(a, ["status", "page", "limit", "after"]))

# Get sales
def action_orders_sales(a):
    return proxy(a, "orders/sales", forward(a, ["status", "page", "limit", "after"]))

# Get a single order
def action_orders_get(a):
    return proxy(a, "orders/get", forward(a, ["id"]))

# Mark order as shipped
def action_orders_ship(a):
    return proxy(a, "orders/ship", forward(a, ["id", "carrier", "tracking", "url"]))

# Confirm order delivery
def action_orders_confirm(a):
    return proxy(a, "orders/confirm", forward(a, ["id"]))

# Buyer opens a dispute requesting a refund
def action_orders_dispute(a):
    return proxy(a, "orders/dispute", forward(a, ["id", "reason", "description"]))

# Seller issues a refund: the whole remainder with no amount, else the amount
# in minor units
def action_orders_refund(a):
    return proxy(a, "orders/refund", forward(a, ["id", "amount"]))

# Buyer cancels an in-progress checkout ("I changed my mind"), clearing the
# reservation so the listing offers Buy now again
def action_reservations_cancel(a):
    return proxy(a, "reservations/cancel", forward(a, ["listing"]))

# How a checkout stands on return from Stripe, by the session id Stripe sent
# the buyer back with: paid, processing, unpaid or expired, and the order or
# subscription it became. The Comptroller fulfils a paid one if its webhook
# has not yet.
def action_checkout_confirm(a):
    return proxy(a, "checkout/confirm", forward(a, ["session"]))

# ---- Subscriptions ----

# Create a subscription
def action_subscriptions_create(a):
    result = proxy(a, "subscriptions/create", forward(a, ["listing", "success_url", "cancel_url", "client_platform"]))
    _attach_redirect(a, result, "checkout_url", "checkout")
    return result

# Get own subscriptions
def action_subscriptions_mine(a):
    return proxy(a, "subscriptions/mine", forward(a, ["status", "page", "limit", "after"]))

# Get subscribers for a listing
def action_subscriptions_subscribers(a):
    return proxy(a, "subscriptions/subscribers", forward(a, ["listing", "status", "page", "limit", "after"]))

# Cancel a subscription
def action_subscriptions_cancel(a):
    return proxy(a, "subscriptions/cancel", forward(a, ["id"]))

# Pause a subscription
def action_subscriptions_pause(a):
    return proxy(a, "subscriptions/pause", forward(a, ["id"]))

# Resume a subscription
def action_subscriptions_resume(a):
    return proxy(a, "subscriptions/resume", forward(a, ["id"]))

# Reactivate a subscription that is scheduled for cancellation
def action_subscriptions_reactivate(a):
    return proxy(a, "subscriptions/reactivate", forward(a, ["id"]))

# Open Stripe's billing portal for a subscription, where the buyer changes the
# card a renewal failed on. return is the page Stripe sends them back to. The
# portal is off-origin: web reaches it through the same-origin "redirect"
# path, as it reaches Checkout; the raw "url" stays for clients outside the
# shell.
def action_subscriptions_portal(a):
    result = proxy(a, "subscriptions/portal", forward(a, ["id", "return"]))
    _attach_redirect(a, result, "url", "redirect")
    return result

# ---- Threads ----

# Create a thread
def action_threads_create(a):
    return proxy(a, "threads/create", forward(a, ["listing", "buyer"]))

# Get own threads
def action_threads_mine(a):
    return proxy(a, "threads/mine", forward(a, ["role", "page", "limit", "after"]))

# Get a thread with messages
def action_threads_get(a):
    return proxy(a, "threads/get", forward(a, ["id"]))

# ---- Messages ----

# Send a message
def action_messages_send(a):
    return proxy(a, "messages/send", forward(a, ["thread", "body"]))

# Mark messages as read
def action_messages_read(a):
    return proxy(a, "messages/read", forward(a, ["thread"]))

# ---- Reviews ----

# Create a review
def action_reviews_create(a):
    return proxy(a, "reviews/create", forward(a, ["order", "rating", "text"]))

# Respond to a review
def action_reviews_respond(a):
    return proxy(a, "reviews/respond", forward(a, ["id", "response"]))

# Get reviews for an account
def action_reviews_account(a):
    return proxy(a, "reviews/account", forward(a, ["id", "role", "page", "limit", "after"]))

# List reviews where the current identity is the subject
def action_reviews_inbox(a):
    return proxy(a, "reviews/inbox", forward(a, ["page", "limit", "after"]))

# List reviews where the current identity is the reviewer
def action_reviews_sent(a):
    return proxy(a, "reviews/sent", forward(a, ["page", "limit", "after"]))

# ---- Appeals ----

# Appeal a held or rejected listing
def action_listings_appeal(a):
    return proxy(a, "listings/appeal", forward(a, ["id", "reason"]))

# ---- Reports ----

# Create a report
def action_reports_create(a):
    return proxy(a, "reports/create", forward(a, ["target", "type", "reason", "details", "thread"]))

# ---- Disputes ----

# Get dispute details
def action_disputes_get(a):
    return proxy(a, "disputes/get", forward(a, ["id"]))

# Respond to a dispute
def action_disputes_respond(a):
    return proxy(a, "disputes/respond", forward(a, ["id", "body"]))

# The buyer withdraws their own open dispute
def action_disputes_withdraw(a):
    return proxy(a, "disputes/withdraw", forward(a, ["id"]))

# Per-object audit timeline (server enforces ownership/staff)
def action_audit_object(a):
    return proxy(a, "audit/object", forward(a, ["kind", "object", "page", "limit", "after"]))

# ---- Saved listings ---- The only per-user state in this app: rows in its own
# database keyed by a.user.identity.id, each holding a JSON snapshot of the
# Listing so the saved page renders in one query.

# List the current user's saved listings, most recently saved first.
def action_saved_list(a):
    if not a.user:
        a.error.label(401, "errors.not_logged_in")
        return
    return {"data": saved_answer(a.user.identity.id)}

# saved_answer(user_id) -> dict: A user's saved listings as saved/list answers
# them, and saved/add and saved/remove with them, so a client can take the
# list a change leaves as the list.
def saved_answer(user_id):
    rows = mochi.db.rows("select listing, data from saved where user=? order by created desc", user_id)
    current = saved_current([r["listing"] for r in rows])
    listings = []
    for r in rows:
        if current == None:
            item = json.decode(r["data"], None)
        else:
            # A listing the Comptroller no longer shows (removed, held by
            # moderation, its seller suspended) is left out but its row kept,
            # so it comes back if a hold is lifted.
            item = current.get(r["listing"])
        if item:
            listings.append(item)
    return {"saved": listings, "total": len(listings)}

# The current card of each saved listing the caller can still open, by id, or
# None when the Comptroller cannot say - unreachable, or older than the batch
# event - so the snapshots stored at save time stand in.
def saved_current(ids):
    current = {}
    for start in range(0, len(ids), 100):
        answer = comptroller_ask("listings/viewer/batch", {"ids": ids[start:start + 100]})
        if type(answer) != "dict":
            return None
        for listing in answer.get("listings") or []:
            current[str(listing["id"])] = listing
    return current

# Save a listing (idempotent). `listing` is the comptroller listing uid; `data`
# is the JSON snapshot of the Listing object to render later. Re-saving refreshes
# the stored snapshot.
def action_saved_add(a):
    if not a.user:
        a.error.label(401, "errors.not_logged_in")
        return
    user_id = a.user.identity.id
    listing_id = _saved_listing_id(a)
    if listing_id == None:
        return
    data = a.input("data")
    if not data:
        a.error.label(400, "errors.invalid_saved_data")
        return
    # A saved snapshot is one listing card's fields; 64 KB is far above any
    # legitimate size and stops junk rows growing to the body cap (the saved
    # table replicates across the user's devices).
    if len(data) > 65536:
        a.error.label(400, "errors.field_too_long", field=mochi.app.label("fields.data"), maximum=65536)
        return
    # Validate the snapshot is decodable JSON before persisting. Decode with a
    # None fallback so a malformed payload is a clean 400, not a 500 (json.decode
    # raises without the default arg).
    if json.decode(data, None) == None:
        a.error.label(400, "errors.invalid_saved_data")
        return
    existing = mochi.db.row("select id from saved where user=? and listing=?", user_id, listing_id)
    if existing:
        mochi.db.execute("update saved set data=? where id=?", data, existing["id"])
    else:
        mochi.db.execute(
            "insert or ignore into saved ( id, user, listing, data, created ) values ( ?, ?, ?, ?, ? )",
            mochi.uid(), user_id, listing_id, data, mochi.time.now())
    return {"data": saved_answer(user_id)}

# Remove a saved listing.
def action_saved_remove(a):
    if not a.user:
        a.error.label(401, "errors.not_logged_in")
        return
    user_id = a.user.identity.id
    listing_id = _saved_listing_id(a)
    if listing_id == None:
        return
    mochi.db.execute("delete from saved where user=? and listing=?", user_id, listing_id)
    return {"data": saved_answer(user_id)}

# Remove all of the current user's saved listings.
def action_saved_clear(a):
    if not a.user:
        a.error.label(401, "errors.not_logged_in")
        return
    mochi.db.execute("delete from saved where user=?", a.user.identity.id)
    return {"data": {"saved": True}}

# Parse and validate the `listing` input. Listing ids are opaque comptroller
# uids (strings), so accept any non-empty value and normalise it to a string
# (the client may send it as a JSON string or number). Emits the error and
# returns None on failure so callers can `if id == None: return`.
def _saved_listing_id(a):
    raw = a.input("listing")
    if raw == None or raw == "":
        a.error.label(400, "errors.listing_required")
        return None
    listing_id = str(raw)
    if listing_id == "":
        a.error.label(400, "errors.listing_required")
        return None
    # Listing ids are mochi.uid() text (~50 chars); anything longer is junk
    # that would only bloat the replicated saved table.
    if len(listing_id) > 100:
        a.error.label(400, "errors.field_too_long", field=mochi.app.label("fields.listing"), maximum=100)
        return None
    return listing_id

# NOTIFY_LABELS are the arguments the Comptroller sends as label keys, and the
# keys each may hold: a listing with no title, a report's reason.
NOTIFY_LABELS = {
    "listing": ["labels.listing.untitled"],
    # A sanction from a report with no notes of staff's names the report's
    # reason by its label.
    "reason": ["labels.reason.prohibited", "labels.reason.counterfeit", "labels.reason.misleading",
               "labels.reason.inappropriate", "labels.reason.spam", "labels.reason.other"],
}

# Notifications from the Comptroller arrive as `message_notify` events. Topics
# are class-level: per-object synthetic ids are dropped so the preferences page
# shows one row per topic. Newer Comptrollers send title_key/body_key/args
# (resolved against this app's labels); older ones send literal title/body.
def event_message_notify(e):
    if e.header("from") != comptroller():
        return
    topic = e.content("topic")
    url = e.content("url")
    if not topic or not url:
        return
    thread = e.content("thread") or ""
    object = e.content("object") or ""

    title_key = e.content("title_key")
    body_key = e.content("body_key")
    if title_key and body_key:
        args = e.content("args") or {}
        if type(args) != "dict":
            args = {}
        # An argument the Comptroller sends as a label key is resolved in the
        # reader's language, as the title and body are. Any other is passed
        # on as written, a listing's own title or a message's words however
        # they begin.
        args = {k: (mochi.app.label(v) if v in NOTIFY_LABELS.get(k, []) else v) for k, v in args.items()}
        title = mochi.app.label(title_key, **args)
        body = mochi.app.label(body_key, **args)
    else:
        # Backward-compat: pre-i18n Comptroller sent literal English strings.
        title = e.content("title") or ""
        body = e.content("body") or ""

    if not title:
        return
    # Stable event id so the same notification delivered twice coalesces;
    # `object` (e.g. "auction-123") keeps two auctions sharing a topic and url
    # apart, and `id`, the uid the Comptroller gives the one event told of (a
    # thread's message, an order's or a dispute's step), keeps each event on
    # the object its own, so the next message in a thread is news. A
    # Comptroller that sends none is keyed as before, by the object alone.
    event_id = topic + ":" + object + ":" + (str(thread) if thread else "") + ":" + url
    occurrence = e.content("id", "")
    if type(occurrence) == "string" and mochi.text.valid(occurrence, "id"):
        event_id += ":" + occurrence
    notify(topic, "", title, body, url, event_id=event_id)
    if thread:
        mochi.websocket.write("market-thread-" + str(thread), {"event": "message"})

# ---- Database ---- The saved table is the only local state; everything else
# proxies to the Comptroller.

def database_upgrade(version):
    if version == 2:
        # Drop the broadcast tables left in the app data DB when broadcast state
        # moved to the per-app system DB - stale copies mislead diagnosis.
        for table in ["sequence", "log", "acknowledged", "received"]:
            mochi.db.execute("drop table if exists " + table)
    if version == 3:
        _create_redirect_table()
    if version == 4:
        # saved_user is a left prefix of saved_user_created — redundant.
        mochi.db.execute("drop index if exists saved_user")
    if version == 5:
        # Where the seller's listings are published on other networks, and the
        # copy of each listing there (the federation plan, phase 30).
        mochi.db.execute("create table if not exists publish ( account text not null primary key, created integer not null )")
        mochi.db.execute("create table if not exists pending ( listing text not null primary key, accounts text not null default '', created integer not null )")
        mochi.db.execute("create table if not exists copies ( listing text not null, account text not null, address text not null, network text not null, remote text not null, url text not null default '', created integer not null, primary key ( listing, account ) )")
        mochi.db.execute("create index if not exists copies_remote on copies( account, remote )")
    if version == 6:
        # Nothing publishes by itself any more, so the seller's list and the
        # listings waiting on approval to be published go.
        mochi.db.execute("drop table if exists publish")
        mochi.db.execute("drop table if exists pending")
    if version == 7:
        # Nor does a shared listing follow its copies: a share hands over a
        # copy of the listing, tied to nothing, so the record of where each
        # listing's copies are goes. They stay where they are.
        mochi.db.execute("drop table if exists copies")

def _create_redirect_table():
    # One-shot store for server-vetted external URLs the browser is sent to via a
    # same-origin redirect (Stripe checkout / onboarding). The shell only lets the
    # top window navigate to same-origin URLs, so an off-origin destination must
    # be reached through a row here that only this app's backend can create.
    mochi.db.execute("create table if not exists redirect ( id text not null primary key, user text not null, url text not null, created integer not null )")
    mochi.db.execute("create index if not exists redirect_created on redirect( created )")

def database_create():
    mochi.db.execute("create table if not exists saved ( id text not null primary key, user text not null, listing text not null, data text not null default '', created integer not null, unique ( user, listing ) )")
    mochi.db.execute("create index if not exists saved_user_created on saved( user, created )")
    _create_redirect_table()
