// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearch } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'
import { getErrorMessage, shellNavigateTop, toast } from '@mochi/web'
import { accountsApi } from '@/api/accounts'
import { useAccountStore } from '@/stores/account-store'

// The address Stripe's hand-back returns the seller to: the page the router is
// on, in full, less a previous ceremony's stripe_* parameters and the shell's
// private _shell and _reload markers. It is the router's location, not the
// frame's: inside the shell WebKit refuses the frame's history mirror, so
// window.location can stay on the page the frame was loaded with, which may not
// be one that finishes the ceremony.
export function stripeReturnAddress(publicHref: string, origin: string) {
  const url = new URL(publicHref, origin)
  for (const key of [...url.searchParams.keys()]) {
    if (key.startsWith('stripe_') || key === '_shell' || key === '_reload') {
      url.searchParams.delete(key)
    }
  }
  return origin + url.pathname + url.search
}

export function useStripeConnect() {
  const { t } = useLingui()
  const router = useRouter()
  const { refresh: refreshAccount } = useAccountStore()
  const [connecting, setConnecting] = useState(false)
  const oauthReturn = useSearch({ strict: false }) as {
    stripe_connected?: string
    stripe_error?: string
    stripe_state?: string
  }
  // A handed-back ceremony is completed once: its code is single-use, and a
  // second effect run would report the spent code as a failure.
  const completing = useRef(false)

  useEffect(() => {
    if (oauthReturn.stripe_state) {
      // Stripe returns every seller to mochi-os.org, where they confirm which
      // Mochi account the Stripe account is bound to; the Comptroller keeps
      // Stripe's code there and hands the ceremony back to the page it started
      // on, on whichever server that is, with its state alone. It is finished
      // here, signed in, so the Comptroller can check the account finishing is
      // the one that started.
      if (completing.current) return
      completing.current = true
      const state = oauthReturn.stripe_state
      window.history.replaceState(null, '', window.location.pathname)
      accountsApi
        .stripeComplete(state)
        .then((result) => {
          if (result.connected === '1') {
            toast.success(t`Stripe connected`)
          } else if (result.connected === 'pending') {
            toast.info(
              t`Stripe linked, but Stripe needs more information before you can accept payments`
            )
          } else {
            toast.error(
              t`Stripe connection failed — please try again or contact support`
            )
          }
          refreshAccount({ force: true })
        })
        .catch(() => {
          toast.error(
            t`Stripe connection failed — please try again or contact support`
          )
        })
    } else if (oauthReturn.stripe_connected === '1') {
      toast.success(t`Stripe connected`)
      refreshAccount({ force: true })
      window.history.replaceState(null, '', window.location.pathname)
    } else if (oauthReturn.stripe_connected === 'pending') {
      toast.info(
        t`Stripe linked, but Stripe needs more information before you can accept payments`
      )
      refreshAccount({ force: true })
      window.history.replaceState(null, '', window.location.pathname)
    } else if (oauthReturn.stripe_error) {
      // The query parameter is attacker-craftable (anyone can share a link
      // with ?stripe_error=<text>), so never render it verbatim as an
      // official-looking toast. Every server-minted cause has the same user
      // action (connect again), so one translated message covers them all.
      toast.error(
        t`Stripe connection failed — please try again or contact support`
      )
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [
    oauthReturn.stripe_state,
    oauthReturn.stripe_connected,
    oauthReturn.stripe_error,
    refreshAccount,
    t,
  ])

  async function connect() {
    setConnecting(true)
    try {
      const { redirect } = await accountsApi.stripeOnboarding(
        stripeReturnAddress(
          router.state.location.publicHref,
          window.location.origin
        )
      )
      // Only the server-vetted same-origin path. The raw `url` is present
      // without `redirect` exactly when the server's allowlist rejected it,
      // so falling back to it would send the user to the destination the
      // server refused.
      if (!redirect) {
        toast.error(t`Failed to start Stripe connect`)
        setConnecting(false)
        return
      }
      shellNavigateTop(redirect)
    } catch (err) {
      toast.error(getErrorMessage(err, t`Failed to start Stripe connect`))
      setConnecting(false)
    }
  }

  return { connecting, connect }
}
