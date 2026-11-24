// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import type { InboxReview, Review, SentReview } from '@/types'
import { client } from './client'
import { endpoints } from './endpoints'

// reviewFromWire(row) -> row: The review with visible as a boolean. The
// Comptroller stores and sends it as the integer 0 or 1, and React renders a
// numeric 0 where `visible && ...` meant nothing.
export function reviewFromWire<T extends Review>(row: T): T {
  return { ...row, visible: !!(row.visible as unknown) }
}

// The same for a page of reviews.
function pageFromWire<T extends Review>(page: {
  reviews: T[]
  total: number
  next?: string
}) {
  return { ...page, reviews: (page.reviews ?? []).map(reviewFromWire) }
}

export const reviewsApi = {
  create: (params: { order: string; rating: number; text?: string }) =>
    client
      .post<{ data: Review }>(endpoints.reviews.create, params)
      .then((r) => reviewFromWire(r.data)),

  respond: (params: { id: string; response: string }) =>
    client
      .post<{ data: Review }>(endpoints.reviews.respond, params)
      .then((r) => reviewFromWire(r.data)),

  account: (params: {
    id: string
    role?: string
    page?: number
    limit?: number
    after?: string
  }) =>
    client
      .post<{ data: { reviews: Review[]; total: number; next?: string } }>(
        endpoints.reviews.account,
        params
      )
      .then((r) => pageFromWire(r.data)),

  inbox: (params: { page?: number; limit?: number; after?: string } = {}) =>
    client
      .post<{
        data: { reviews: InboxReview[]; total: number; next?: string }
      }>(endpoints.reviews.inbox, params)
      .then((r) => pageFromWire(r.data)),

  sent: (params: { page?: number; limit?: number; after?: string } = {}) =>
    client
      .post<{
        data: { reviews: SentReview[]; total: number; next?: string }
      }>(endpoints.reviews.sent, params)
      .then((r) => pageFromWire(r.data)),
}
