// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { client } from './client'
import { endpoints } from './endpoints'

export interface Dispute {
  id: string
  order: string
  opener: string
  reason: string
  description: string
  status: string
  response: string
  resolution: string
  resolver: string
  // Who closed it: 'staff', 'seller', 'stripe', or 'buyer' for a dispute the
  // buyer withdrew. Empty while it is open.
  decider?: string
  fee: number
  fee_refunded: number
  evidence_due: number
  refund_amount: number
  created: number
  resolved: number
}

export const disputesApi = {
  respond: (params: { id: string; body: string }) =>
    client
      .post<{ data: Dispute }>(endpoints.disputes.respond, params)
      .then((r) => r.data),

  // The buyer closes their own open or answered dispute for the seller.
  withdraw: (id: string) =>
    client
      .post<{ data: Dispute }>(endpoints.disputes.withdraw, { id })
      .then((r) => r.data),
}
