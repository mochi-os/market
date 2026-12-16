// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { useLingui } from '@lingui/react/macro'

export function useConditions() {
  const { t } = useLingui()
  return [
    {
      value: 'new' as const,
      label: t({ message: 'New', context: 'item condition' }),
    },
    { value: 'used' as const, label: t`Used` },
    { value: 'refurbished' as const, label: t`Refurbished` },
  ]
}

export function useListingTypes() {
  const { t } = useLingui()
  return [
    { value: 'physical' as const, label: t`Physical` },
    { value: 'digital' as const, label: t`Digital` },
  ]
}

export function usePricingModels() {
  const { t } = useLingui()
  return [
    { value: 'fixed' as const, label: t`Fixed price` },
    { value: 'pwyw' as const, label: t`Pay what you want` },
    { value: 'subscription' as const, label: t`Subscription` },
    { value: 'auction' as const, label: t`Auction` },
  ]
}

export function useDeliveryMethods() {
  const { t } = useLingui()
  return [
    { value: 'shipping' as const, label: t`Shipping` },
    { value: 'pickup' as const, label: t`Pickup` },
    {
      value: 'download' as const,
      label: t({ message: 'Download', context: 'delivery method' }),
    },
  ]
}

// The largest digital asset a listing may hold, in bytes: the Comptroller's
// ASSET_SIZE_MAXIMUM. The editor refuses a larger file before sending it.
export const ASSET_SIZE_MAXIMUM = 100 * 1024 * 1024

// The largest listing photo, in bytes: the Comptroller's PHOTO_SIZE_MAXIMUM.
// The editor refuses a larger file before sending it.
export const PHOTO_SIZE_MAXIMUM = 10 * 1024 * 1024

// Static currency data; only `label` needs translation, via useCurrencies().
// `minimum` is a fallback for the Comptroller's CURRENCY_MINIMUMS (live values
// come from accounts/fees) and sits above Stripe's published minimum, which
// applies in the seller's settlement currency (#446).
export const CURRENCIES_DATA = [
  { value: 'eur' as const, symbol: '€', decimals: 2, minimum: 50 },
  { value: 'jpy' as const, symbol: '¥', decimals: 0, minimum: 100 },
  { value: 'gbp' as const, symbol: '£', decimals: 2, minimum: 30 },
  { value: 'usd' as const, symbol: '$', decimals: 2, minimum: 50 },
]

export function useCurrencies() {
  const { t } = useLingui()
  const labels = {
    eur: t`Euro`,
    jpy: t`Japanese yen`,
    gbp: t`UK pound`,
    usd: t`US dollar`,
  }
  return CURRENCIES_DATA.map((currency) => ({
    ...currency,
    label: labels[currency.value],
  }))
}

export function useIntervals() {
  const { t } = useLingui()
  return [
    { value: 'monthly' as const, label: t`Monthly` },
    { value: 'yearly' as const, label: t`Yearly` },
  ]
}

export function useAuctionDurations() {
  const { t } = useLingui()
  return [
    { value: '1' as const, label: t`1 day` },
    { value: '3' as const, label: t`3 days` },
    { value: '5' as const, label: t`5 days` },
    { value: '7' as const, label: t`7 days` },
    { value: '10' as const, label: t`10 days` },
    { value: '14' as const, label: t`14 days` },
  ]
}

export function useSortOptions() {
  const { t } = useLingui()
  return [
    { value: 'recent' as const, label: t`Most recent` },
    { value: 'price_low' as const, label: t`Price: low to high` },
    { value: 'price_high' as const, label: t`Price: high to low` },
    { value: 'rating' as const, label: t`Seller rating` },
  ]
}

export function useDisputeReasons() {
  const { t } = useLingui()
  return [
    { value: 'not_received' as const, label: t`Not received` },
    { value: 'not_as_described' as const, label: t`Not as described` },
    { value: 'damaged' as const, label: t`Damaged` },
    { value: 'unauthorised' as const, label: t`Payment not made by me` },
    { value: 'other' as const, label: t`Other` },
  ]
}

// Stripe chargeback reasons (per Stripe docs). Used when dispute.opener === 'stripe'.
export function useStripeChargebackReasons(): Record<string, string> {
  const { t } = useLingui()
  return {
    bank_cannot_process: t`Bank could not process`,
    check_returned: t`Cheque returned`,
    credit_not_processed: t`Credit not processed`,
    customer_initiated: t`Customer initiated`,
    debit_not_authorized: t`Debit not allowed`,
    duplicate: t`Duplicate charge`,
    fraudulent: t`Fraudulent`,
    general: t`General`,
    incorrect_account_details: t`Incorrect account details`,
    insufficient_funds: t`Insufficient funds`,
    noncompliant: t`Non-compliant`,
    product_not_received: t`Product not received`,
    product_unacceptable: t`Product unacceptable`,
    subscription_canceled: t`Subscription cancelled`,
    unrecognized: t`Unknown charge`,
  }
}

export function useReportReasons() {
  const { t } = useLingui()
  return [
    { value: 'prohibited' as const, label: t`Prohibited or illegal item` },
    { value: 'counterfeit' as const, label: t`Counterfeit or stolen` },
    { value: 'misleading' as const, label: t`Misleading description` },
    { value: 'inappropriate' as const, label: t`Inappropriate content` },
    { value: 'spam' as const, label: t`Spam or scam` },
    { value: 'other' as const, label: t`Other` },
  ]
}

// useReasonText() -> (reason) -> text: A sanction's or a warning's stored
// reason as the reader reads it. Where staff wrote no notes the Comptroller
// stores the report's reason code, which is named by its label; anything
// else is staff's own words, shown as written.
export function useReasonText() {
  const reasons = useReportReasons()
  return (reason: string) =>
    reasons.find((r) => r.value === reason)?.label ?? reason
}

// The reasons that fit a conversation rather than a listing.
export function useConversationReportReasons() {
  const reasons = useReportReasons()
  return reasons.filter((r) =>
    ['prohibited', 'inappropriate', 'spam', 'other'].includes(r.value)
  )
}
