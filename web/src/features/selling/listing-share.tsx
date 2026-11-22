// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
//
// Sharing a listing: a post of it in one of the user's feeds, a message of it
// in one of their chats, or its link copied. Offered to anyone signed in, the
// seller and buyers alike, on a listing anyone may see.
import { APP_ROUTES } from '@/config/routes'
import type { Listing } from '@/types'
import { getAppPath, type Share } from '@mochi/web'
import { useFormatPrice } from '@/lib/format'

// The moderation states of a listing anyone may see, as the server reads them.
const VISIBLE = ['approved', 'review', 'manual']

/** Whether a listing may be shared: live for sale, and not held for review. */
export function shareable(listing: Listing): boolean {
  return (
    listing.status === 'active' &&
    VISIBLE.includes(listing.moderation ?? 'approved')
  )
}

/**
 * A listing in words, as a share of it says it: its title, then after a
 * blank line its price where it has one, since a feed's post joins lines a
 * single newline parts. Its page, which the share links to, says the rest.
 */
export function listingWords(
  listing: Pick<Listing, 'title' | 'price' | 'currency'>,
  formatPrice: (amount: number, currency: string) => string
): string {
  if (listing.price > 0 && listing.currency) {
    return `${listing.title}\n\n${formatPrice(listing.price, listing.currency)}`
  }
  return listing.title
}

/** A listing's page here. */
export function listingAddress(id: string): string {
  return window.location.origin + getAppPath() + APP_ROUTES.LISTINGS.VIEW(id)
}

/** What a Share of a listing shares, as its words and its page's address. */
export function useListingShare(): (listing: Listing) => Share {
  const formatPrice = useFormatPrice()
  return (listing) => ({
    text: listingWords(listing, formatPrice),
    url: listingAddress(listing.id),
  })
}
