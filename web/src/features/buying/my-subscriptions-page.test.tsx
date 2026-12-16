// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import type { Subscription } from '@/types'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MySubscriptionsPage } from './my-subscriptions-page'

const state = vi.hoisted(() => ({
  subscriptions: [] as Subscription[],
  portal: vi.fn(),
  cancel: vi.fn(),
  navigate: vi.fn(),
  error: vi.fn(),
  invalidate: vi.fn(),
}))

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useLoaderData: () => ({
    data: {
      subscriptions: state.subscriptions,
      total: state.subscriptions.length,
    },
    error: null,
  }),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ invalidate: state.invalidate }),
  useSearch: () => ({}),
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}))
vi.mock('@mochi/web', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mochi/web')>()),
  shellNavigateTop: state.navigate,
  toast: { error: state.error, success: vi.fn(), info: vi.fn() },
  toastAction: (promise: Promise<unknown>) => promise,
}))
vi.mock('@/api/subscriptions', () => ({
  subscriptionsApi: {
    mine: () => Promise.resolve({ subscriptions: [], total: 0 }),
    portal: state.portal,
    cancel: state.cancel,
  },
}))

function subscription(fields: Partial<Subscription>): Subscription {
  return {
    id: 's1',
    listing: 'l1',
    buyer: 'b1',
    seller: 'v1',
    interval: 'monthly',
    amount: 500,
    currency: 'gbp',
    status: 'active',
    starts: 100,
    ends: 2000000000,
    created: 100,
    cancelled: 0,
    title: 'Magazine',
    ...fields,
  }
}

const settle = () => act(() => Promise.resolve())

function show() {
  return render(
    <I18nProvider i18n={i18n}>
      <MySubscriptionsPage />
    </I18nProvider>
  )
}

async function openMenu() {
  const trigger = screen.getByRole('button', {
    name: 'Open subscription actions',
  })
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
  await settle()
  return within(screen.getByRole('menu'))
}

beforeEach(() => {
  i18n.loadAndActivate({ locale: 'en', messages: {} })
  state.subscriptions = []
  state.portal.mockReset()
  state.cancel.mockReset()
  state.navigate.mockReset()
  state.error.mockReset()
  window.history.replaceState(null, '', '/market/subscriptions')
})

// A renewal that failed leaves the subscription past due: the buyer can give
// Stripe a new card or cancel.
describe('A past-due subscription', () => {
  it('offers to update the payment method and to cancel', async () => {
    state.subscriptions = [subscription({ status: 'past_due' })]
    show()
    await settle()
    const menu = await openMenu()
    expect(
      menu.getByRole('menuitem', { name: 'Update payment method' })
    ).toBeInTheDocument()
    expect(menu.getByRole('menuitem', { name: 'Cancel' })).toBeInTheDocument()
  })

  it("opens Stripe's billing portal through the server's redirect", async () => {
    state.subscriptions = [subscription({ status: 'past_due' })]
    state.portal.mockResolvedValue({
      url: 'https://billing.stripe.com/p/session/x',
      redirect: '/market/-/redirect?id=r1',
    })
    show()
    await settle()
    const menu = await openMenu()
    fireEvent.click(
      menu.getByRole('menuitem', { name: 'Update payment method' })
    )
    await settle()
    expect(state.portal).toHaveBeenCalledWith({
      id: 's1',
      return: `${window.location.origin}/market/subscriptions`,
    })
    expect(state.navigate).toHaveBeenCalledWith('/market/-/redirect?id=r1')
  })

  it("never follows Stripe's address the server did not vet", async () => {
    state.subscriptions = [subscription({ status: 'past_due' })]
    state.portal.mockResolvedValue({
      url: 'https://billing.stripe.com/p/session/x',
    })
    show()
    await settle()
    const menu = await openMenu()
    fireEvent.click(
      menu.getByRole('menuitem', { name: 'Update payment method' })
    )
    await settle()
    expect(state.navigate).not.toHaveBeenCalled()
    expect(state.error).toHaveBeenCalledWith('Failed to open payment settings')
  })

  it('says a cancel ends access at once', async () => {
    state.subscriptions = [subscription({ status: 'past_due' })]
    show()
    await settle()
    const menu = await openMenu()
    fireEvent.click(menu.getByRole('menuitem', { name: 'Cancel' }))
    await settle()
    expect(
      screen.getByText(
        'This will cancel Magazine now. Its renewal payment failed, so access ends straight away.'
      )
    ).toBeInTheDocument()
  })

  it('keeps the payment update off a subscription that is paid up', async () => {
    state.subscriptions = [subscription({ status: 'active' })]
    show()
    await settle()
    const menu = await openMenu()
    expect(
      menu.queryByRole('menuitem', { name: 'Update payment method' })
    ).toBeNull()
  })

  // Its listing was removed, which schedules every subscription to end: the
  // Comptroller opens no billing portal and reactivates nothing for it, but
  // ends it now, so Stripe stops retrying the unpaid renewal.
  it('offers only Cancel once it is scheduled to end', async () => {
    state.subscriptions = [
      subscription({
        status: 'past_due',
        cancelled: 1700000000,
        listing_status: 'removed',
      }),
    ]
    show()
    await settle()
    const menu = await openMenu()
    expect(menu.getByRole('menuitem', { name: 'Cancel' })).toBeInTheDocument()
    expect(
      menu.queryByRole('menuitem', { name: 'Update payment method' })
    ).toBeNull()
    expect(menu.queryByRole('menuitem', { name: 'Reactivate' })).toBeNull()
  })

  it('keeps the payment update off a listing no longer for sale', async () => {
    state.subscriptions = [
      subscription({ status: 'past_due', listing_status: 'removed' }),
    ]
    show()
    await settle()
    const menu = await openMenu()
    expect(
      menu.queryByRole('menuitem', { name: 'Update payment method' })
    ).toBeNull()
    expect(menu.getByRole('menuitem', { name: 'Cancel' })).toBeInTheDocument()
  })
})

describe('A subscription scheduled to end', () => {
  it('offers Reactivate while its listing is for sale', async () => {
    state.subscriptions = [
      subscription({ cancelled: 1700000000, listing_status: 'active' }),
    ]
    show()
    await settle()
    const menu = await openMenu()
    expect(
      menu.getByRole('menuitem', { name: 'Reactivate' })
    ).toBeInTheDocument()
    expect(menu.queryByRole('menuitem', { name: 'Cancel' })).toBeNull()
  })

  it('offers nothing once its listing is gone', async () => {
    state.subscriptions = [
      subscription({ cancelled: 1700000000, listing_status: 'removed' }),
    ]
    show()
    await settle()
    expect(
      screen.queryByRole('button', { name: 'Open subscription actions' })
    ).toBeNull()
  })
})
