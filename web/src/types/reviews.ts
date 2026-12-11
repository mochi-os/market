// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.

export interface Review {
  id: string
  order: string
  reviewer: string
  subject: string
  role: string
  rating: number
  text: string
  response: string
  // The Comptroller sends 0 or 1; reviewsApi and ordersApi turn it into a
  // boolean as the row arrives (reviewFromWire), so a review still inside its
  // blind window never renders a stray 0.
  visible: boolean
  status: string
  created: number
  listing?: string
  listing_title?: string
  // Sent where the Comptroller names the party; reviews/account keeps the
  // reviewer anonymous and sends "".
  reviewer_fingerprint?: string
  subject_fingerprint?: string
}

export interface InboxReview extends Review {
  reviewer_name: string
  reviewer_fingerprint?: string
}

export interface SentReview extends Review {
  subject_name: string
  subject_fingerprint?: string
}
