// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import {
  useDisputeReasons,
  useReportReasons,
  useStripeChargebackReasons,
} from '@/config/constants'
import { useLingui } from '@lingui/react/macro'

// Every action the Comptroller writes on a row a buyer or seller can read:
// one naming an order, listing, subscription, dispute, auction or their own
// account (audit_can_view). Payment, category and configuration rows are
// staff's alone.
export function useActionLabels(): Record<string, string> {
  const { t } = useLingui()
  return {
    'order.created': t`Order placed`,
    'order.paid': t`Payment received`,
    'order.shipped': t`Shipped`,
    'order.completed': t`Completed`,
    'order.refunded': t`Refunded`,
    'order.refund_failed': t`Refund failed`,
    'order.chargeback': t`Chargeback received`,
    'order.chargeback_won': t`Chargeback dismissed`,
    'order.chargeback_lost': t`Chargeback upheld`,
    'order.staff_read': t`Viewed by staff`,
    'dispute.opened': t`Refund requested`,
    'dispute.responded': t`Seller responded`,
    'dispute.resolved_buyer': t`Refund approved`,
    'dispute.resolved_seller': t`Refund declined`,
    'listing.created': t`Listing created`,
    'listing.deleted': t`Listing deleted`,
    'listing.published': t`Listing published`,
    'listing.relisted': t`Relisted`,
    'listing.removed': t`Removed`,
    'listing.cleared': t`Cleared from seller's list`,
    'listing.approved': t`Approved by staff`,
    'listing.rejected': t`Rejected by staff`,
    'listing.warning': t`Warning issued`,
    'listing.appeal_submitted': t`Appeal submitted`,
    'listing.appeal_decided': t`Appeal decided`,
    'auction.created': t`Auction created`,
    'auction.opened': t`Auction opened`,
    'auction.bid_placed': t`Bid placed`,
    'auction.ended_sold': t`Auction sold`,
    'auction.ended_unsold': t`Auction ended unsold`,
    'auction.payment_overdue': t`Auction payment overdue`,
    'auction.cancelled': t`Auction cancelled`,
    'subscription.created': t`Subscription created`,
    'subscription.activated': t`Subscription activated`,
    'subscription.active': t`Returned to active`,
    'subscription.cancel_scheduled': t`Cancellation scheduled`,
    'subscription.cancelled': t({
      message: 'Cancelled',
      context: 'subscription status',
    }),
    'subscription.paused': t`Paused`,
    'subscription.resumed': t`Resumed`,
    'subscription.reactivated': t`Reactivated`,
    'subscription.past_due': t`Payment past due`,
    'subscription.chargeback': t`Chargeback received`,
    'subscription.chargeback_won': t`Chargeback dismissed`,
    'subscription.chargeback_lost': t`Chargeback upheld`,
    'review.created': t`Review submitted`,
    'review.responded': t`Response posted`,
    'review.revealed': t`Review revealed`,
    'review.remove': t`Review removed`,
    'review.restore': t`Review restored`,
    'report.created': t`Reported`,
    'report.actioned': t`Report actioned`,
    'account.seller_activated': t`Seller activated`,
    'account.stripe_connected': t`Stripe connected`,
    'account.stripe_onboarded': t`Stripe onboarded`,
    'account.stripe_restricted': t`Stripe restricted`,
    'account.stripe_disconnected': t`Stripe disconnected`,
    'account.suspended': t`Suspended as seller`,
    'account.unsuspended': t`Unsuspended`,
    'account.banned': t`Banned`,
    'account.unbanned': t`Unbanned`,
    'thread.staff_read': t`Viewed by staff`,
    'staff.team_added': t`Staff member added`,
    'staff.team_removed': t`Staff member removed`,
    'staff.team_role_changed': t`Staff role changed`,
  }
}

function useReportActionLabels(): Record<string, string> {
  const { t } = useLingui()
  return {
    dismiss: t`Dismissed`,
    warn: t`Seller warned`,
    remove: t`Listing removed`,
    suspend: t`Suspended as seller`,
    ban: t`Account banned`,
  }
}

// A listing's moderation state, as the Comptroller stores it.
function useModerationLabels(): Record<string, string> {
  const { t } = useLingui()
  return {
    approved: t`Approved`,
    review: t`Under review`,
    hold: t`Held for review`,
    manual: t`Approved by staff`,
    rejected: t`Rejected`,
  }
}

// How an action came about, where the Comptroller records it.
function useViaLabels(): Record<string, string> {
  const { t } = useLingui()
  return {
    seller: t`Refunded by the seller`,
    staff: t`Refunded by staff`,
    stripe: t`Refund made on Stripe`,
    reconciled: t`Refund confirmed by Stripe`,
    refund: t`Settled by a refund`,
    automatic: t`Completed automatically`,
    withdrawn: t`Withdrawn by the buyer`,
    dispute_resolved_seller: t`Resolved (seller)`,
    stripe_oauth: t`Stripe connected`,
    instant: t`Instant purchase`,
  }
}

// Builds the detail line shown after an entry's action label. The field
// order here is market's own — staff lists the same fields in a different
// order, so the two apps keep separate formatters over the shared timeline.
export function useFormatAuditDetail() {
  const { t } = useLingui()
  const resolveReason = useResolveReason()
  const REPORT_ACTION_LABELS = useReportActionLabels()
  const MODERATION_LABELS = useModerationLabels()
  const VIA_LABELS = useViaLabels()

  return function formatAuditDetail(
    data: Record<string, unknown> | null,
    action: string,
    formatPrice: (amount: number, currency: string) => string
  ): string | null {
    if (!data) return null
    const bits: string[] = []
    const resolvedReason = resolveReason(
      action,
      typeof data.reason === 'string' ? data.reason : undefined
    )
    if (resolvedReason) bits.push(resolvedReason)
    if (
      typeof data.amount === 'number' &&
      typeof data.currency === 'string' &&
      data.currency
    ) {
      bits.push(formatPrice(data.amount, data.currency))
    }
    if (
      typeof data.refund_amount === 'number' &&
      typeof data.currency === 'string' &&
      data.currency
    ) {
      let amountStr = formatPrice(data.refund_amount, data.currency)
      if (data.partial === true && typeof data.total === 'number') {
        const totalStr = formatPrice(data.total, data.currency)
        amountStr += ' ' + t`of ${totalStr}`
      }
      bits.push(amountStr)
    }
    if (typeof data.notes === 'string' && data.notes) bits.push(data.notes)
    if (typeof data.description === 'string' && data.description)
      bits.push(data.description)
    if (typeof data.carrier === 'string' && data.carrier) {
      const tracking =
        typeof data.tracking === 'string' && data.tracking
          ? `: ${data.tracking}`
          : ''
      bits.push(`${data.carrier}${tracking}`)
    }
    // Only a report's action is a decision a reader is told of, and only in
    // words: a token this client has no label for is left out.
    if (
      action === 'report.actioned' &&
      typeof data.action === 'string' &&
      REPORT_ACTION_LABELS[data.action]
    )
      bits.push(REPORT_ACTION_LABELS[data.action])
    if (data.decision === 'upheld') bits.push(t`Appeal upheld`)
    if (data.decision === 'denied') bits.push(t`Appeal denied`)
    const moderation =
      typeof data.moderation === 'string'
        ? MODERATION_LABELS[data.moderation]
        : undefined
    if (moderation) bits.push(t`moderation: ${moderation}`)
    if (typeof data.via === 'string' && VIA_LABELS[data.via])
      bits.push(VIA_LABELS[data.via])
    return bits.length > 0 ? bits.join(' — ') : null
  }
}

function useResolveReason() {
  const { t } = useLingui()
  const disputeReasons = useDisputeReasons()
  const reportReasons = useReportReasons()
  const stripeReasons = useStripeChargebackReasons()

  const reportReasonLabels: Record<string, string> = Object.fromEntries(
    reportReasons.map((r) => [r.value, r.label])
  )
  const listingRemoved = t`Listing removed`

  // The reason tokens each action is written with, as the Comptroller writes
  // them. A token not listed is shown as nothing, never as itself.
  const REASON_LABELS: Record<string, Record<string, string>> = {
    'dispute.opened': Object.fromEntries(
      disputeReasons.map((r) => [r.value, r.label])
    ),
    'order.chargeback': stripeReasons,
    'subscription.chargeback': stripeReasons,
    'auction.ended_unsold': {
      no_bids: t`No bids placed`,
      reserve_not_met: t`Reserve not met`,
      no_winning_bid: t`No winning bid`,
    },
    'auction.cancelled': {
      listing_removed: listingRemoved,
      payment_unavailable: t`Payment unavailable`,
    },
    'subscription.cancelled': {
      checkout_expired: t`Checkout expired`,
      period_ended: t`Subscription period ended`,
    },
    'subscription.cancel_scheduled': { listing_removed: listingRemoved },
    'account.stripe_disconnected': {
      deauthorized: t`Stripe access revoked`,
      unreachable: t`Stripe account unreachable`,
      duplicate: t`Stripe account linked to another account`,
    },
    'review.revealed': { timeout: t`Review period ended` },
  }

  // Actions whose reason is what a person wrote: a reporter, staff removing,
  // rejecting or sanctioning, or a seller appealing. Acting on a report
  // without notes of its own records the report's reason instead.
  const WRITTEN_REASONS = new Set([
    'account.banned',
    'account.suspended',
    'listing.appeal_submitted',
    'listing.rejected',
    'listing.removed',
    'listing.warning',
    'report.created',
  ])

  return function resolveReason(
    action: string,
    raw: string | undefined
  ): string | null {
    if (!raw) return null
    const label = REASON_LABELS[action]?.[raw]
    if (label) return label
    if (WRITTEN_REASONS.has(action)) return reportReasonLabels[raw] ?? raw
    return null
  }
}
