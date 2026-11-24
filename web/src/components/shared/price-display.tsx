// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import type { Listing } from '@/types'
import { Trans } from '@lingui/react/macro'
import { useFormatPrice } from '@/lib/format'

interface PriceDisplayProps {
  listing: Pick<Listing, 'price' | 'currency' | 'pricing' | 'interval'>
}

export function PriceDisplay({ listing }: PriceDisplayProps) {
  const formatPrice = useFormatPrice()
  if (listing.pricing === 'auction') {
    return (
      <span className='text-sm font-semibold'>
        <Trans>Auction</Trans>
      </span>
    )
  }

  const price = formatPrice(listing.price, listing.currency)

  if (listing.pricing === 'pwyw') {
    return (
      <span>
        <Trans>From {price}</Trans>
      </span>
    )
  }

  // A row that does not say its period (a profile's listing card) shows the
  // price alone rather than guess one.
  if (listing.pricing === 'subscription' && listing.interval === 'yearly') {
    return (
      <span>
        <Trans>{price} per year</Trans>
      </span>
    )
  }
  if (listing.pricing === 'subscription' && listing.interval === 'monthly') {
    return (
      <span>
        <Trans>{price} per month</Trans>
      </span>
    )
  }

  return <span>{price}</span>
}
