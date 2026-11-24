// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import type {
  Asset,
  Listing,
  Order,
  OrderCreateResponse,
  Review,
} from '@/types'
import { client } from './client'
import type { Dispute } from './disputes'
import { endpoints } from './endpoints'
import { reviewFromWire } from './reviews'

export const ordersApi = {
  create: (params: Record<string, unknown>) =>
    client
      .post<{ data: OrderCreateResponse }>(endpoints.orders.create, params)
      .then((r) => r.data),

  auction: (params: Record<string, unknown>) =>
    client
      .post<{ data: OrderCreateResponse }>(endpoints.orders.auction, params)
      .then((r) => r.data),

  purchases: (params: {
    status?: string
    page?: number
    limit?: number
    after?: string
  }) =>
    client
      .post<{ data: { orders: Order[]; total: number; next?: string } }>(
        endpoints.orders.purchases,
        params
      )
      .then((r) => r.data),

  sales: (params: {
    status?: string
    page?: number
    limit?: number
    after?: string
  }) =>
    client
      .post<{ data: { orders: Order[]; total: number; next?: string } }>(
        endpoints.orders.sales,
        params
      )
      .then((r) => r.data),

  get: (id: string) =>
    client
      .post<{
        data: {
          order: Order
          listing: Listing
          assets: Asset[]
          dispute: Dispute | null
          review: Review | null
          peer_review:
            | (Review & {
                reviewer_name?: string
                reviewer_fingerprint?: string
              })
            | null
          can_review: boolean
        }
      }>(endpoints.orders.get, { id })
      .then((r) => ({
        ...r.data,
        review: r.data.review ? reviewFromWire(r.data.review) : null,
        peer_review: r.data.peer_review
          ? reviewFromWire(r.data.peer_review)
          : null,
      })),

  // ship and confirm answer the order as get answers it.
  ship: (params: {
    id: string
    carrier?: string
    tracking?: string
    url?: string
  }) =>
    client
      .post<{ data: Order }>(endpoints.orders.ship, params)
      .then((r) => r.data),

  confirm: (id: string) =>
    client
      .post<{ data: Order }>(endpoints.orders.confirm, { id })
      .then((r) => r.data),

  dispute: (params: { id: string; reason?: string; description?: string }) =>
    client
      .post<{ data: { order: Order } }>(endpoints.orders.dispute, params)
      .then((r) => r.data),

  // The whole remainder with no amount; else amount in minor units, at least 1.
  refund: (params: { id: string; amount?: number }) =>
    client
      .post<{ data: { order: Order; dispute: Dispute | null } }>(
        endpoints.orders.refund,
        params
      )
      .then((r) => r.data),
}

// What Stripe says of a Checkout session the buyer came back from: paid, still
// processing (a delayed method), or unpaid or expired. A paid session is
// fulfilled as the webhook would be, so the order or subscription exists.
export interface CheckoutConfirmation {
  status: 'paid' | 'processing' | 'unpaid' | 'expired'
  order: string
  subscription: string
}

export const checkoutApi = {
  confirm: (session: string) =>
    client
      .post<{ data: CheckoutConfirmation }>(endpoints.checkout.confirm, {
        session,
      })
      .then((r) => r.data),
}

export const reservationsApi = {
  // Cancel an in-progress checkout for a listing, releasing the reservation
  cancel: (listing: string) =>
    client
      .post<{ data: unknown }>(endpoints.reservations.cancel, { listing })
      .then((r) => r.data),
}
