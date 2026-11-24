// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import type { ReactNode } from 'react'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useActionLabels, useFormatAuditDetail } from './audit-labels'

// Every action the Comptroller's log_audit and audit_transaction calls write
// on a row a buyer or seller can read, the composed ones
// (subscription.<status>, dispute.<status>, review.<action>,
// account.suspended/banned, listing.rejected/removed) spelled out. Payment,
// category and configuration rows name no order, listing, subscription,
// dispute, auction or account, so audit_can_view gives them to staff alone. A
// key added there belongs here and in the labels.
const WRITTEN = [
  'account.banned',
  'account.seller_activated',
  'account.stripe_connected',
  'account.stripe_disconnected',
  'account.stripe_onboarded',
  'account.stripe_restricted',
  'account.suspended',
  'account.unbanned',
  'account.unsuspended',
  'auction.bid_placed',
  'auction.cancelled',
  'auction.created',
  'auction.ended_sold',
  'auction.ended_unsold',
  'auction.opened',
  'auction.payment_overdue',
  'dispute.opened',
  'dispute.resolved_buyer',
  'dispute.resolved_seller',
  'dispute.responded',
  'listing.appeal_decided',
  'listing.appeal_submitted',
  'listing.approved',
  'listing.cleared',
  'listing.created',
  'listing.deleted',
  'listing.published',
  'listing.rejected',
  'listing.relisted',
  'listing.removed',
  'listing.warning',
  'order.chargeback',
  'order.chargeback_lost',
  'order.chargeback_won',
  'order.completed',
  'order.created',
  'order.paid',
  'order.refund_failed',
  'order.refunded',
  'order.shipped',
  'order.staff_read',
  'report.actioned',
  'report.created',
  'review.created',
  'review.remove',
  'review.responded',
  'review.restore',
  'review.revealed',
  'staff.team_added',
  'staff.team_removed',
  'staff.team_role_changed',
  'subscription.activated',
  'subscription.active',
  'subscription.cancel_scheduled',
  'subscription.cancelled',
  'subscription.chargeback',
  'subscription.chargeback_lost',
  'subscription.chargeback_won',
  'subscription.created',
  'subscription.past_due',
  'subscription.paused',
  'subscription.reactivated',
  'subscription.resumed',
  'thread.staff_read',
]

const wrapper = ({ children }: { children: ReactNode }) => (
  <I18nProvider i18n={i18n}>{children}</I18nProvider>
)

function hook<T>(use: () => T): T {
  return renderHook(use, { wrapper }).result.current
}

const price = (amount: number, currency: string) => `${currency}:${amount}`

describe('useActionLabels', () => {
  const labels = hook(useActionLabels)

  it('labels every action the Comptroller writes', () => {
    expect(WRITTEN.filter((action) => !labels[action])).toEqual([])
  })

  it('labels nothing the Comptroller does not write to a buyer or seller', () => {
    expect(Object.keys(labels).filter((action) => !WRITTEN.includes(action)))
      .toEqual([])
  })

  it('labels a cancelled auction, a staff read of an order and a failed refund', () => {
    expect(labels['auction.cancelled']).toBe('Auction cancelled')
    expect(labels['order.staff_read']).toBe('Viewed by staff')
    expect(labels['order.refund_failed']).toBe('Refund failed')
  })
})

describe('useFormatAuditDetail', () => {
  it('has words for every reason token the Comptroller writes', () => {
    const format = hook(useFormatAuditDetail)
    const reasons: [string, string, string][] = [
      ['auction.ended_unsold', 'no_bids', 'No bids placed'],
      ['auction.ended_unsold', 'reserve_not_met', 'Reserve not met'],
      ['auction.ended_unsold', 'no_winning_bid', 'No winning bid'],
      ['auction.cancelled', 'listing_removed', 'Listing removed'],
      ['auction.cancelled', 'payment_unavailable', 'Payment unavailable'],
      ['subscription.cancelled', 'checkout_expired', 'Checkout expired'],
      ['subscription.cancelled', 'period_ended', 'Subscription period ended'],
      ['subscription.cancel_scheduled', 'listing_removed', 'Listing removed'],
      ['account.stripe_disconnected', 'deauthorized', 'Stripe access revoked'],
      [
        'account.stripe_disconnected',
        'unreachable',
        'Stripe account unreachable',
      ],
      [
        'account.stripe_disconnected',
        'duplicate',
        'Stripe account linked to another account',
      ],
      ['review.revealed', 'timeout', 'Review period ended'],
      ['dispute.opened', 'damaged', 'Damaged'],
      ['order.chargeback', 'duplicate', 'Duplicate charge'],
      ['subscription.chargeback', 'fraudulent', 'Fraudulent'],
    ]
    for (const [action, reason, words] of reasons) {
      expect(format({ reason }, action, price)).toBe(words)
    }
  })

  it('shows an unknown reason token as nothing, never as itself', () => {
    const format = hook(useFormatAuditDetail)
    expect(
      format({ reason: 'something_new' }, 'auction.cancelled', price)
    ).toBeNull()
  })

  it('shows the words a person wrote as their reason', () => {
    const format = hook(useFormatAuditDetail)
    expect(format({ reason: 'Fake photos' }, 'listing.rejected', price)).toBe(
      'Fake photos'
    )
  })

  it('names a moderation state in words, and no state it does not know', () => {
    const format = hook(useFormatAuditDetail)
    expect(format({ moderation: 'hold' }, 'listing.published', price)).toBe(
      'moderation: Held for review'
    )
    expect(
      format({ moderation: 'something_new' }, 'listing.published', price)
    ).toBeNull()
  })

  it("prints a report's action in words, and no other action value", () => {
    const format = hook(useFormatAuditDetail)
    expect(format({ action: 'warn' }, 'report.actioned', price)).toBe(
      'Seller warned'
    )
    expect(format({ action: 'warn' }, 'listing.removed', price)).toBeNull()
  })

  it('has words for every way the Comptroller says an action came about', () => {
    const format = hook(useFormatAuditDetail)
    const vias: [string, string, string][] = [
      ['order.refunded', 'seller', 'Refunded by the seller'],
      ['order.refunded', 'staff', 'Refunded by staff'],
      ['order.refunded', 'stripe', 'Refund made on Stripe'],
      ['order.refunded', 'reconciled', 'Refund confirmed by Stripe'],
      ['dispute.resolved_buyer', 'refund', 'Settled by a refund'],
      ['order.completed', 'automatic', 'Completed automatically'],
      ['dispute.resolved_seller', 'withdrawn', 'Withdrawn by the buyer'],
      ['order.completed', 'dispute_resolved_seller', 'Resolved (seller)'],
      ['account.seller_activated', 'stripe_oauth', 'Stripe connected'],
      ['auction.ended_sold', 'instant', 'Instant purchase'],
    ]
    for (const [action, via, words] of vias) {
      expect(format({ via }, action, price)).toBe(words)
    }
    expect(format({ via: 'something_new' }, 'order.completed', price))
      .toBeNull()
  })
})
