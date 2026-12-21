// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLoaderData, useNavigate } from '@tanstack/react-router'
import { CURRENCIES_DATA, useDeliveryMethods } from '@/config/constants'
import { APP_ROUTES } from '@/config/routes'
import { Trans, useLingui } from '@lingui/react/macro'
import {
  Button,
  Card,
  CardContent,
  EmptyState,
  GeneralError,
  Input,
  Label,
  Main,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
  getAppPath,
  getErrorMessage,
  shellNavigateTop,
  usePageTitle,
} from '@mochi/web'
import { Bell, CreditCard, ShoppingCart } from 'lucide-react'
import { ordersApi } from '@/api/orders'
import { subscriptionsApi } from '@/api/subscriptions'
import { useAccountStore } from '@/stores/account-store'
import {
  EMPTY_ADDRESS,
  addressFromAccount,
  type AddressValues,
} from '@/lib/address'
import { checkoutTotal } from '@/lib/checkout'
import {
  useFormatPrice,
  toMinorUnits,
  fromMinorUnits,
  currencyDecimals,
  priceRegex,
} from '@/lib/format'
import {
  byRegionName,
  cheapestCovering,
  coveringOptions,
  useRegionName,
  useRegions,
} from '@/lib/shipping'
import { AddressFields } from '@/components/shared/address-fields'

export function CheckoutPage() {
  const { t } = useLingui()
  const formatPrice = useFormatPrice()
  const DELIVERY_METHODS = useDeliveryMethods()
  usePageTitle(t`Checkout`)
  const { data, error } = useLoaderData({
    from: '/_authenticated/checkout/$listingId',
  })
  const navigate = useNavigate()
  const [delivery, setDelivery] = useState(() => {
    const methods = DELIVERY_METHODS.filter((d) => {
      if (d.value === 'shipping' && !data?.listing?.shipping) return false
      if (d.value === 'pickup' && !data?.listing?.pickup) return false
      if (d.value === 'download' && data?.listing?.type !== 'digital')
        return false
      return true
    })
    return methods.length === 1 ? methods[0].value : ''
  })
  const [option, setOption] = useState('')
  const [amount, setAmount] = useState('')
  const [loading, setLoading] = useState(false)

  const [address, setAddress] = useState<AddressValues>(EMPTY_ADDRESS)
  const { data: regions } = useRegions()
  const regionName = useRegionName()

  // Start from the address saved on the buyer's own account, once it is read,
  // unless the buyer has begun one here.
  const account = useAccountStore((s) => s.account)
  const refreshAccount = useAccountStore((s) => s.refresh)
  useEffect(() => {
    void refreshAccount()
  }, [refreshAccount])
  const seededRef = useRef(false)
  useEffect(() => {
    if (!account || seededRef.current) return
    seededRef.current = true
    setAddress((current) =>
      Object.values(current).some((value) => value.trim())
        ? current
        : addressFromAccount(account)
    )
  }, [account])

  // The options that ship to the buyer's country, by the names the buyer
  // reads; the cheapest is chosen for them, and they may choose another.
  const shippingOptions = useMemo(
    () =>
      byRegionName(
        coveringOptions(data?.shipping ?? [], regions, address.address_country),
        regionName
      ),
    [data?.shipping, regions, address.address_country, regionName]
  )
  // A country has been entered and no option ships there.
  const unshipped =
    address.address_country.trim() !== '' && shippingOptions.length === 0

  // Seed the pay-what-you-want amount with the listing's minimum; an empty
  // field gets past the client guard and fails on the server.
  const pwywListing = data?.listing
  useEffect(() => {
    if (pwywListing?.pricing === 'pwyw') {
      // Format to the currency's decimal places ("1.00", not "1"; "100" for
      // zero-decimal currencies like JPY) so the prefilled value reads as money.
      setAmount(
        fromMinorUnits(pwywListing.price, pwywListing.currency).toFixed(
          // i18n-format-ok: raw numeric input prefilled value, not locale display
          currencyDecimals(pwywListing.currency)
        )
      )
    }
  }, [pwywListing])

  // Chosen again when the country changes, or once the groups' countries
  // arrive, never over the buyer's own choice otherwise.
  const chosenForRef = useRef('')
  useEffect(() => {
    const country = address.address_country
    const key = `${country}:${regions ? 'regions' : ''}`
    if (!country || chosenForRef.current === key) return
    chosenForRef.current = key
    const cheapest = cheapestCovering(shippingOptions, regions, country)
    setOption((current) =>
      cheapest
        ? String(cheapest.id)
        : shippingOptions.some((s) => String(s.id) === current)
          ? current
          : ''
    )
  }, [address.address_country, shippingOptions, regions])

  if (error) {
    return (
      <>
        <PageHeader
          icon={<ShoppingCart className='size-4 md:size-5' />}
          title={t`Checkout`}
        />
        <Main>
          <GeneralError error={error} minimal mode='inline' />
        </Main>
      </>
    )
  }

  if (!data) {
    return (
      <>
        <PageHeader
          icon={<ShoppingCart className='size-4 md:size-5' />}
          title={t`Checkout`}
        />
        <Main>
          <EmptyState icon={ShoppingCart} title={t`Listing not found`} />
        </Main>
      </>
    )
  }

  const { listing, auction } = data

  const itemPrice =
    listing.pricing === 'pwyw' && amount
      ? toMinorUnits(amount, listing.currency)
      : listing.pricing === 'auction'
        ? auction?.bid || 0
        : listing.price
  // Postage is charged only for delivery by shipping, so the summary and the
  // total follow the delivery chosen, not an option left from before.
  const { postage: selectedShipping, total } = checkoutTotal(
    itemPrice,
    delivery,
    shippingOptions,
    option
  )

  // Handle subscription
  if (listing.pricing === 'subscription') {
    async function handleSubscribe() {
      setLoading(true)
      try {
        const base = window.location.origin + getAppPath()
        const result = await subscriptionsApi.create({
          listing: listing.id,
          success_url: `${base}/subscriptions`,
          cancel_url: `${base}/listings/${listing.id}`,
        })
        // Only the server-vetted same-origin path. checkout_url is the raw
        // off-origin URL, and the server sets `checkout` only when that URL
        // passed its Stripe allowlist - so falling back to it would navigate
        // the user precisely to a destination the server just refused.
        if (result.checkout) {
          shellNavigateTop(result.checkout)
        } else {
          toast.error(
            t`Payment checkout could not be started — the seller may not have completed payment setup`
          )
        }
      } catch (err) {
        toast.error(getErrorMessage(err, t`Failed to subscribe`))
      } finally {
        setLoading(false)
      }
    }

    return (
      <>
        <PageHeader
          icon={<ShoppingCart className='size-4 md:size-5' />}
          title={t`Subscribe`}
          back={{
            label: t`Back`,
            onFallback: () =>
              navigate({ to: APP_ROUTES.LISTINGS.VIEW(listing.id) }),
          }}
        />
        <Main>
          <div className='mx-auto max-w-lg space-y-4'>
            <Card className='rounded-lg'>
              <CardContent className='space-y-3 p-5'>
                <p className='text-muted-foreground text-xs font-medium tracking-wider uppercase'>
                  <Trans>You are subscribing to</Trans>
                </p>
                <h3 className='text-base leading-snug font-semibold'>
                  {listing.title}
                </h3>
                <div className='border-border flex items-baseline gap-1 border-t pt-3'>
                  <span className='text-2xl font-bold tabular-nums'>
                    {formatPrice(listing.price, listing.currency)}
                  </span>
                  <span className='text-muted-foreground text-sm'>
                    {listing.interval === 'yearly' ? (
                      <Trans>/ year</Trans>
                    ) : (
                      <Trans>/ month</Trans>
                    )}
                  </span>
                </div>
              </CardContent>
            </Card>
            {data.my_subscription ? (
              <div className='space-y-2'>
                <p className='text-muted-foreground text-center text-sm'>
                  <Trans>You are already subscribed to this listing.</Trans>
                </p>
                <Button
                  variant='outline'
                  className='h-11 w-full'
                  onClick={() => navigate({ to: APP_ROUTES.SUBSCRIPTIONS })}
                >
                  <Bell className='size-4' />
                  <Trans>Manage subscription</Trans>
                </Button>
              </div>
            ) : (
              <Button
                className='h-11 w-full'
                onClick={handleSubscribe}
                loading={loading}
                icon={<Bell className='size-4' />}
              >
                {t`Subscribe`}
              </Button>
            )}
          </div>
        </Main>
      </>
    )
  }

  // Determine available delivery methods
  const available = DELIVERY_METHODS.filter((d) => {
    if (d.value === 'shipping' && !listing.shipping) return false
    if (d.value === 'pickup' && !listing.pickup) return false
    if (d.value === 'download' && listing.type !== 'digital') return false
    return true
  })

  async function handleCreateOrder() {
    setLoading(true)
    try {
      const base = window.location.origin + getAppPath()
      const params: Record<string, unknown> = {
        listing: listing.id,
        delivery,
        success_url: `${base}/purchases?paid=1`,
        cancel_url: `${base}/listings/${listing.id}`,
      }
      if (delivery === 'shipping' && option) {
        params.option = option
        Object.assign(params, address)
      }
      if (listing.pricing === 'pwyw' && amount) {
        const amountMinor = toMinorUnits(amount, listing.currency)
        if (amountMinor < listing.price) {
          toast.error(
            t`Amount must be at least ${formatPrice(listing.price, listing.currency)}`
          )
          setLoading(false)
          return
        }
        params.amount = amountMinor
      }

      const result =
        listing.pricing === 'auction'
          ? await ordersApi.auction(params)
          : await ordersApi.create(params)
      // Same as above: the raw checkout_url is only ever present when the
      // server's allowlist rejected it.
      if (result.checkout) {
        shellNavigateTop(result.checkout)
      } else if (result.order?.id) {
        // Free order — completed without Stripe
        navigate({ to: APP_ROUTES.PURCHASE(result.order.id) })
      } else {
        toast.error(
          t`Payment checkout could not be started — the seller may not have completed payment setup`
        )
      }
    } catch (err) {
      toast.error(getErrorMessage(err, t`Failed to create order`))
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <PageHeader
        icon={<ShoppingCart className='size-4 md:size-5' />}
        title={t`Checkout`}
        back={{
          label: t`Back`,
          onFallback: () =>
            navigate({ to: APP_ROUTES.LISTINGS.VIEW(listing.id) }),
        }}
      />
      <Main>
        <div className='grid grid-cols-1 gap-6 pb-16 lg:grid-cols-[1fr_22rem]'>
          <div className='min-w-0 space-y-4 lg:order-1'>
            <Card className='rounded-lg'>
              <CardContent className='flex items-center gap-3 p-3 sm:gap-4 sm:p-4'>
                <span className='bg-primary/10 text-primary inline-flex size-12 shrink-0 items-center justify-center rounded-lg sm:size-14'>
                  <ShoppingCart className='size-5 sm:size-6' />
                </span>
                <div className='min-w-0 flex-1'>
                  <p className='text-muted-foreground text-[11px] font-medium tracking-wider uppercase sm:text-xs'>
                    <Trans>Item</Trans>
                  </p>
                  <h3 className='line-clamp-2 text-sm font-semibold sm:text-base'>
                    {listing.title}
                  </h3>
                  {auction && (
                    <p className='text-muted-foreground text-xs'>
                      {auction.instant > 0 && auction.bid === auction.instant
                        ? t`Buy it now`
                        : t`Winning bid`}
                    </p>
                  )}
                </div>
                <span className='shrink-0 text-base font-semibold tabular-nums sm:text-lg'>
                  {formatPrice(itemPrice, listing.currency)}
                </span>
              </CardContent>
            </Card>

            {listing.pricing === 'pwyw' &&
              (() => {
                const symbol =
                  CURRENCIES_DATA.find((c) => c.value === listing.currency)
                    ?.symbol ?? listing.currency.toUpperCase()
                const minDisplay = formatPrice(listing.price, listing.currency)
                const placeholder = fromMinorUnits(
                  listing.price,
                  listing.currency
                ).toFixed(
                  // i18n-format-ok: raw numeric input placeholder, not locale display
                  currencyDecimals(listing.currency)
                )
                const belowMin =
                  amount !== '' &&
                  toMinorUnits(amount, listing.currency) < listing.price
                return (
                  <div className='space-y-2'>
                    <div className='space-y-1'>
                      <Label htmlFor='amount'>{t`Your price`}</Label>
                      <p
                        id='amount-hint'
                        className='text-muted-foreground text-xs'
                      >
                        {t`Minimum ${minDisplay}`}
                      </p>
                    </div>
                    <div className='relative w-full'>
                      <span
                        aria-hidden
                        className='text-muted-foreground pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3 text-sm'
                      >
                        {symbol}
                      </span>
                      <Input
                        id='amount'
                        type='text'
                        inputMode={
                          currencyDecimals(listing.currency) === 0
                            ? 'numeric'
                            : 'decimal'
                        }
                        className='ps-7 tabular-nums'
                        value={amount}
                        placeholder={placeholder}
                        aria-describedby='amount-hint'
                        aria-invalid={belowMin}
                        onChange={(e) => {
                          const val = e.target.value
                          if (
                            val !== '' &&
                            !priceRegex(listing.currency).test(val)
                          )
                            return
                          setAmount(val)
                        }}
                      />
                    </div>
                    {belowMin && (
                      <p className='text-destructive text-xs' role='alert'>
                        {t`Amount must be at least ${minDisplay}`}
                      </p>
                    )}
                  </div>
                )
              })()}

            {available.length > 1 && (
              <div>
                <Label htmlFor='delivery'>
                  <Trans>Delivery method</Trans>
                </Label>
                <Select value={delivery} onValueChange={setDelivery}>
                  <SelectTrigger id='delivery'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {available.map((d) => (
                      <SelectItem key={d.value} value={d.value}>
                        {d.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {delivery === 'shipping' && (data.shipping ?? []).length > 0 && (
              <>
                <AddressFields
                  values={address}
                  onChange={(field, value) =>
                    setAddress((prev) => ({ ...prev, [field]: value }))
                  }
                  idPrefix='checkout'
                />

                <div>
                  {/* The label names the picker only while there is one: a
                      label for a status line labels nothing. */}
                  <Label htmlFor={unshipped ? undefined : 'shipping-option'}>
                    <Trans>Shipping option</Trans>
                  </Label>
                  {/* A country no option ships to is said so, rather than an
                      empty picker that leaves Pay disabled with no reason. */}
                  {unshipped ? (
                    <p
                      className='text-muted-foreground text-sm'
                      role='status'
                    >
                      {t`This listing does not ship to ${regionName(address.address_country.trim())}`}
                    </p>
                  ) : (
                    <Select value={option} onValueChange={setOption}>
                      <SelectTrigger id='shipping-option'>
                        <SelectValue
                          placeholder={t`Choose a shipping option`}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {shippingOptions.map((s) => {
                          // One whole message: days is the seller's own text
                          // ("3-5"), so it cannot take a plural.
                          const region = regionName(s.region)
                          const price = formatPrice(s.price, s.currency)
                          const days = s.days
                          return (
                            <SelectItem key={s.id} value={String(s.id)}>
                              {days
                                ? t`${region} — ${price} (${days} days)`
                                : t`${region} — ${price}`}
                            </SelectItem>
                          )
                        })}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Order summary sidebar */}
          <aside className='min-w-0 space-y-4 lg:sticky lg:top-[calc(var(--sticky-top,0px)+4rem)] lg:order-2 lg:self-start'>
            <Card className='rounded-lg'>
              <CardContent className='space-y-4 p-5'>
                <p className='text-muted-foreground text-xs font-medium tracking-wider uppercase'>
                  <Trans>Order summary</Trans>
                </p>
                <div className='space-y-1'>
                  <h3 className='text-base leading-snug font-semibold'>
                    {listing.title}
                  </h3>
                  {auction && (
                    <p className='text-muted-foreground text-xs'>
                      {auction.instant > 0 && auction.bid === auction.instant
                        ? t`Buy it now`
                        : t`Winning bid`}
                    </p>
                  )}
                </div>

                <div className='border-border space-y-2 border-t pt-3 text-sm'>
                  <div className='flex justify-between'>
                    <span className='text-muted-foreground'>
                      <Trans>Item</Trans>
                    </span>
                    <span className='tabular-nums'>
                      {formatPrice(itemPrice, listing.currency)}
                    </span>
                  </div>
                  {selectedShipping ? (
                    <div className='flex justify-between'>
                      <span className='text-muted-foreground'>
                        <Trans>Shipping</Trans>
                      </span>
                      <span className='tabular-nums'>
                        {formatPrice(
                          selectedShipping.price,
                          selectedShipping.currency
                        )}
                      </span>
                    </div>
                  ) : (
                    delivery === 'shipping' && (
                      <div className='flex justify-between'>
                        <span className='text-muted-foreground'>
                          <Trans>Shipping</Trans>
                        </span>
                        <span className='text-muted-foreground'>
                          <Trans>Select option</Trans>
                        </span>
                      </div>
                    )
                  )}
                </div>

                <div className='border-border flex items-baseline justify-between border-t pt-3'>
                  <span className='text-sm font-medium'>
                    <Trans>Total</Trans>
                  </span>
                  <span className='text-2xl font-bold tabular-nums'>
                    {formatPrice(total, listing.currency)}
                  </span>
                </div>

                <Button
                  className='h-11 w-full'
                  onClick={handleCreateOrder}
                  loading={loading}
                  icon={<CreditCard className='size-4' />}
                  disabled={
                    !delivery ||
                    // Shipping needs an option and an address before Pay - the
                    // fields resolve_delivery requires.
                    (delivery === 'shipping' &&
                      (!option ||
                        !address.address_name.trim() ||
                        !address.address_line1.trim() ||
                        !address.address_city.trim() ||
                        !address.address_country.trim())) ||
                    (listing.pricing === 'pwyw' &&
                      (!amount ||
                        toMinorUnits(amount, listing.currency) < listing.price))
                  }
                >
                  {total === 0 ? t`Get it free` : t`Proceed to payment`}
                </Button>

                <p className='text-muted-foreground text-center text-xs'>
                  <Trans>Secure payment via Stripe</Trans>
                </p>
              </CardContent>
            </Card>
          </aside>
        </div>
      </Main>
    </>
  )
}
