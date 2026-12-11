// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.

export interface Account {
  id: string
  // The 9-character fingerprint a profile is addressed by, from a Comptroller
  // that sends it.
  fingerprint?: string
  name: string
  biography: string
  business: number
  company: string
  vat: string
  address_name: string
  address_line1: string
  address_line2: string
  address_city: string
  address_region: string
  address_postcode: string
  address_country: string
  location: string
  seller: number
  stripe: string
  stripe_testmode: boolean
  onboarded: number
  verified: number
  status: string
  reason: string
  rating: number
  reviews: number
  sales: number
  created: number
  updated: number
  // A seller's public profile: their latest listings for sale, each a card.
  listings?: ProfileListing[]
}

// A listing on a seller's public profile: photo is its first photo's id, the
// one the public photo route serves, or "" for none.
export interface ProfileListing {
  id: string
  title: string
  price: number
  currency: string
  pricing: string
  type: string
  photo: string
  // Sent with a subscription by a Comptroller that sends it.
  interval?: string
}

export interface AccountSummary {
  id: string
  // As on Account.
  fingerprint?: string
  name: string
  location: string
  status?: string
  verified?: number
  onboarded?: number
  rating: number
  reviews: number
  sales: number
  created: number
}

export interface Fees {
  platform: number
  // Per-currency minimum price in minor units, from the Comptroller's
  // CURRENCY_MINIMUMS. Optional so the client still works against an older
  // Comptroller; CURRENCIES_DATA carries the fallback copy.
  minimums?: Record<string, number>
}
