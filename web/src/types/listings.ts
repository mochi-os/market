// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import type {
  Condition,
  Currency,
  Interval,
  ListingStatus,
  ListingType,
  PricingModel,
} from './common'

export interface Listing {
  id: string
  seller: string
  title: string
  description: string
  category: string
  tags: string
  condition: Condition
  type: ListingType
  pricing: PricingModel
  price: number
  currency: Currency
  interval: Interval
  pickup: number
  shipping: number
  location: string
  information: string
  quantity: number
  score: number
  factors: string
  moderation: string
  moderator: string
  moderated: number
  notes: string
  status: ListingStatus
  created: number
  updated: number
  photo?: Photo | null
  seller_name?: string
  seller_fingerprint?: string
  seller_rating?: number
  seller_reviews?: number
  seller_onboarded?: number
  my_subscription?: { id: string; status: string } | null
  // On the seller's own list: an appeal of the hold or rejection waits on
  // staff. Absent from a Comptroller that predates it.
  appeal_pending?: boolean
}

export interface Photo {
  id: string
  object: string
  name: string
  size: number
  content_type: string
  rank: number
  created: number
  image: boolean
}

export interface Asset {
  id: string
  listing: string
  hosting: string
  filename: string
  size: number
  mime: string
  position: number
}

export interface ShippingOption {
  id: string
  listing: string
  region: string
  price: number
  currency: string
  days: string
  notes: string
}

export interface Category {
  id: string
  parent: string
  name: string
  slug: string
  icon: string
  digital: number
  physical: number
  position: number
  active: number
  children: number
}
