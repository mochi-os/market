// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import type { Order } from '@/types'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Dispute } from '@/api/disputes'
import { OrderDetailPage } from './order-detail-page'

const state = vi.hoisted(() => ({
  withdraw: vi.fn(),
  invalidate: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  loaded: null as unknown as Record<string, unknown>,
}))

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useLoaderData: () => state.loaded,
  useNavigate: () => vi.fn(),
  useRouter: () => ({ invalidate: state.invalidate }),
  useSearch: () => ({}),
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}))
vi.mock('@mochi/web', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mochi/web')>()),
  toast: { success: state.success, error: state.error, info: vi.fn() },
}))
vi.mock('@/api/disputes', () => ({
  disputesApi: { withdraw: state.withdraw },
}))
vi.mock('@/components/shared/audit-timeline', () => ({
  AuditTimeline: () => null,
}))
vi.mock('@/features/listing/message-sheet', () => ({
  MessageSheet: () => null,
}))

const settle = () => act(() => Promise.resolve())

function dispute(fields: Partial<Dispute>): Dispute {
  return {
    id: 'd1',
    order: 'o1',
    opener: 'b1',
    reason: 'not_received',
    description: 'Nothing came.',
    status: 'open',
    response: '',
    resolution: '',
    resolver: '',
    fee: 0,
    fee_refunded: 0,
    evidence_due: 0,
    refund_amount: 0,
    created: 1,
    resolved: 0,
    ...fields,
  }
}

function load(found: Dispute | null) {
  state.loaded = {
    data: {
      order: {
        id: 'o1',
        listing: 'l1',
        buyer: 'b1',
        seller: 's1',
        total: 2000,
        refunded: 0,
        currency: 'gbp',
        delivery: 'shipping',
        status: found && found.status === 'open' ? 'disputed' : 'delivered',
        created: 1,
      } as Order,
      listing: { id: 'l1', title: 'Teapot', status: 'active' },
      assets: [],
      dispute: found,
      review: null,
      peer_review: null,
      can_review: false,
    },
    error: null,
  }
}

function show() {
  return render(
    <I18nProvider i18n={i18n}>
      <OrderDetailPage />
    </I18nProvider>
  )
}

beforeEach(() => {
  i18n.loadAndActivate({ locale: 'en', messages: {} })
  state.withdraw.mockReset().mockResolvedValue(dispute({}))
  state.invalidate.mockReset().mockResolvedValue(undefined)
  state.success.mockReset()
  state.error.mockReset()
})

// The buyer may close their own dispute while it is open or answered.
describe('Withdrawing a dispute', () => {
  it.each(['open', 'responded'])(
    'is offered on a %s dispute the buyer opened, after a confirmation',
    async (status) => {
      load(dispute({ status }))
      show()
      fireEvent.click(screen.getByRole('button', { name: 'Withdraw dispute' }))
      await settle()
      expect(state.withdraw).not.toHaveBeenCalled()
      expect(screen.getByText('Withdraw dispute?')).toBeInTheDocument()
      const buttons = screen.getAllByRole('button', {
        name: 'Withdraw dispute',
      })
      fireEvent.click(buttons[buttons.length - 1])
      await settle()
      expect(state.withdraw).toHaveBeenCalledWith('d1')
      expect(state.success).toHaveBeenCalledWith('Dispute withdrawn')
      expect(state.invalidate).toHaveBeenCalled()
    },
    // The page is large and its first render slow on a loaded machine.
    20_000
  )

  it('is not offered on a chargeback, which is the bank’s', () => {
    load(dispute({ opener: 'stripe', reason: 'fraudulent', description: '' }))
    show()
    expect(screen.queryByRole('button', { name: 'Withdraw dispute' })).toBeNull()
  })

  it.each(['resolved_buyer', 'resolved_seller'])(
    'is not offered on a %s dispute',
    (status) => {
      load(dispute({ status }))
      show()
      expect(
        screen.queryByRole('button', { name: 'Withdraw dispute' })
      ).toBeNull()
    }
  )

  it('says a withdrawn dispute was withdrawn by the buyer', () => {
    load(dispute({ status: 'resolved_seller', decider: 'buyer' }))
    show()
    expect(screen.getByText('Withdrawn by the buyer')).toBeInTheDocument()
  })

  // THE POINT: a reason neither list knows reads as another reason, never as
  // its stored token.
  it('names a reason it does not know as another reason', () => {
    load(dispute({ reason: 'invented_reason' }))
    show()
    expect(screen.getByText('Other reason')).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('invented')
  })

  it('names a chargeback reason it does not know as another reason', () => {
    load(dispute({ opener: 'stripe', reason: 'brand_new_reason', description: '' }))
    show()
    expect(screen.getByText('Chargeback: Other reason')).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('brand')
  })

  it('shows the refusal the Comptroller answers', async () => {
    load(dispute({}))
    state.withdraw.mockRejectedValue(new Error('Dispute is not open'))
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw dispute' }))
    await settle()
    const buttons = screen.getAllByRole('button', { name: 'Withdraw dispute' })
    fireEvent.click(buttons[buttons.length - 1])
    await settle()
    expect(state.error).toHaveBeenCalledWith('Dispute is not open')
  })
})
