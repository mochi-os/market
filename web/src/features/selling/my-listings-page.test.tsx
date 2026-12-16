// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Listing } from '@/types'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MyListingsPage } from './my-listings-page'

const state = vi.hoisted(() => ({
  listings: [] as Listing[],
  removal: vi.fn(),
  appeal: vi.fn(),
  // What each listing's Share was handed, by the listing it was drawn for.
  shared: [] as { share: () => { text: string; url?: string } }[],
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useLoaderData: () => ({
    data: { listings: state.listings, total: state.listings.length },
    error: null,
  }),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ invalidate: vi.fn() }),
}))
// The submenu is lib/web's, tested there; here it says what it was handed.
vi.mock('@mochi/web', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mochi/web')>()),
  ShareSubmenu: (props: (typeof state.shared)[number]) => {
    state.shared.push(props)
    return <div role='menuitem'>Share</div>
  },
}))
vi.mock('@/stores/account-store', () => ({
  useAccountStore: () => ({ isSeller: true, isOnboarded: true }),
}))
vi.mock('@/api/listings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/listings')>()
  return {
    ...actual,
    listingsApi: {
      ...actual.listingsApi,
      removalCheck: state.removal,
      appeal: state.appeal,
    },
  }
})

const listing: Listing = {
  id: 'l1',
  seller: 's1',
  title: 'Teapot',
  description: '',
  category: '',
  tags: '[]',
  condition: 'new',
  type: 'physical',
  pricing: 'fixed',
  price: 0,
  currency: 'gbp',
  interval: 'monthly',
  pickup: 0,
  shipping: 0,
  location: '',
  information: '',
  quantity: 1,
  score: 0,
  factors: '',
  moderation: 'approved',
  moderator: '',
  moderated: 0,
  notes: '',
  status: 'active',
  created: 0,
  updated: 0,
}

function show(...listings: Listing[]) {
  state.listings = listings
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider i18n={i18n}>
        <MyListingsPage />
      </I18nProvider>
    </QueryClientProvider>
  )
}

// The listing's ⋯ menu, opened: its Share item, or null.
function menu() {
  fireEvent.pointerDown(screen.getByRole('button', { name: 'More actions' }), {
    button: 0,
    pointerType: 'mouse',
  })
  return screen.queryByRole('menuitem', { name: 'Share' })
}

beforeEach(() => {
  i18n.load('en', {})
  i18n.activate('en')
  state.shared = []
  window.history.replaceState(null, '', '/market/account/seller')
})

// The Comptroller refuses a second appeal while one waits on staff, so a
// rejected listing whose appeal is pending offers none.
describe('Appealing a rejected listing', () => {
  const rejected = { ...listing, status: 'removed', moderation: 'rejected' }

  it('is offered while no appeal is pending', () => {
    show(rejected as Listing)
    expect(screen.getByRole('button', { name: 'Appeal' })).toBeInTheDocument()
  })

  it('is not offered while an appeal is pending', () => {
    show({ ...rejected, appeal_pending: true } as Listing)
    expect(screen.queryByRole('button', { name: 'Appeal' })).toBeNull()
  })

  it('is not offered again once submitted', async () => {
    state.appeal.mockReset().mockResolvedValue({})
    show(rejected as Listing)
    fireEvent.click(screen.getByRole('button', { name: 'Appeal' }))
    fireEvent.change(
      screen.getByPlaceholderText('Why should this listing be reconsidered?'),
      { target: { value: 'It is a teapot.' } }
    )
    fireEvent.click(screen.getByRole('button', { name: 'Submit appeal' }))
    await act(() => Promise.resolve())
    await act(() => Promise.resolve())
    expect(state.appeal).toHaveBeenCalledWith('l1', 'It is a teapot.')
    expect(screen.queryByRole('button', { name: 'Appeal' })).toBeNull()
  })
})

describe('Sharing a listing', () => {
  it('is offered on a listing live for sale', () => {
    show(listing)
    expect(menu()).not.toBeNull()
  })

  it('is offered on a listing under automatic review, which anyone may see', () => {
    show({ ...listing, moderation: 'review' })
    expect(menu()).not.toBeNull()
  })

  it.each([
    ['held for review', { moderation: 'hold' }],
    ['rejected', { moderation: 'rejected' }],
    ['a draft', { status: 'draft', moderation: '' }],
    ['ended', { status: 'expired' }],
    ['sold', { status: 'sold' }],
  ] as const)('is not offered on a listing %s', (_, change) => {
    show({ ...listing, ...change } as Listing)
    expect(menu()).toBeNull()
  })

  // The title, then the price as a paragraph of its own; the page says the
  // rest, the description included.
  it('shares its title and price, and its page here', () => {
    show({
      ...listing,
      price: 1250,
      description: 'Holds four cups.',
    })
    expect(menu()).not.toBeNull()
    expect(state.shared[state.shared.length - 1]?.share()).toEqual({
      text: 'Teapot\n\n£12.50',
      url: window.location.origin + '/market/listings/l1',
    })
  })
})

// The messages the page asked for, as a translator sees them.
function asked(spy: { mock: { calls: unknown[][] } }): string[] {
  return spy.mock.calls.map(([first, , options]) =>
    typeof first === 'object' && first !== null
      ? String((first as { message?: string }).message ?? '')
      : String((options as { message?: string } | undefined)?.message ?? '')
  )
}

// A translator sees the removal warning whole, the count inside it.
describe('Removing a listing with bidders or subscribers', () => {
  const remove = async () => {
    fireEvent.pointerDown(
      screen.getByRole('button', { name: 'More actions' }),
      { button: 0, pointerType: 'mouse' }
    )
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove listing' }))
    await act(() => Promise.resolve())
    await act(() => Promise.resolve())
  }

  it.each([
    [
      { has_active_auction: true, active_bidders: 1, active_subscribers: 0 },
      'This will cancel the auction and notify 1 active bidder. The listing will be hidden from buyers; you can relist it later as a new draft.',
      /^\{\w+, plural, one \{This will cancel the auction and notify # active bidder\. .*\} other \{This will cancel the auction and notify # active bidders\. /,
    ],
    [
      { has_active_auction: false, active_bidders: 0, active_subscribers: 3 },
      'This will cancel 3 active subscriptions at the end of the current billing period. Subscribers will be notified. The listing will be hidden from buyers.',
      /^\{\w+, plural, one \{This will cancel # active subscription at .*\} other \{This will cancel # active subscriptions at /,
    ],
  ])('warns in one message', async (check, text, message) => {
    state.removal.mockResolvedValue({ has_active_orders: false, ...check })
    const spy = vi.spyOn(i18n, '_')
    show(listing)
    await remove()
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(asked(spy).some((asked) => message.test(asked))).toBe(true)
    spy.mockRestore()
  })
})
