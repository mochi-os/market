// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
//
// Share on a listing's own page: offered to anyone signed in, the seller or a
// buyer, on a live listing, and to no anonymous visitor.
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Listing } from '@/types'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { useAuthStore } from '@mochi/web'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ListingPage } from './listing-page'

const state = vi.hoisted(() => ({
  listing: null as unknown,
  account: null as { id: string } | null,
  shared: [] as { share: () => { text: string; url?: string } }[],
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useLoaderData: () => ({
    data: {
      listing: state.listing,
      shipping: [],
      assets: [],
      seller: { id: 's1', name: 'Seller', status: 'active' },
      auction: null,
      bids: [],
      threads: 0,
      my_order: null,
      my_reservation: null,
      my_subscription: null,
      appeal_pending: false,
      warnings: [],
    },
    photos: { listing: 'l1', list: Promise.resolve([]) },
    error: null,
  }),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ invalidate: vi.fn() }),
  useParams: () => ({}),
  useSearch: () => ({}),
}))
// The menu is lib/web's, tested there; here it says what it was handed.
vi.mock('@mochi/web', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mochi/web')>()),
  ShareMenu: (
    props: (typeof state.shared)[number] & { children: ReactNode }
  ) => {
    state.shared.push(props)
    return <>{props.children}</>
  },
}))
vi.mock('@/stores/account-store', () => ({
  useAccountStore: () => ({ account: state.account }),
}))
vi.mock('@/lib/recently-viewed', () => ({ addRecentlyViewed: vi.fn() }))
vi.mock('@/lib/reported', () => ({
  isReported: () => Promise.resolve(false),
  markReported: vi.fn(),
}))
vi.mock('@/api/reviews', () => ({
  reviewsApi: {
    account: () => Promise.resolve({ reviews: [], total: 0 }),
  },
}))
vi.mock('@/components/shared/saved-button', () => ({
  SavedButton: () => null,
}))
vi.mock('@/components/shared/audit-timeline', () => ({
  AuditTimeline: () => null,
}))

const listing: Listing = {
  id: 'l1',
  seller: 's1',
  title: 'Teapot',
  description: 'Holds four cups.',
  category: '',
  tags: '[]',
  condition: 'new',
  type: 'physical',
  pricing: 'fixed',
  price: 1250,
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

function show() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider i18n={i18n}>
        <ListingPage />
      </I18nProvider>
    </QueryClientProvider>
  )
}

// The header draws its actions for a wide screen and for a phone.
const share = () => screen.queryAllByRole('button', { name: 'Share' })

describe('Share on a listing page', () => {
  beforeEach(() => {
    i18n.load('en', {})
    i18n.activate('en')
    state.listing = listing
    state.account = { id: 'buyer' }
    state.shared = []
    useAuthStore.setState({ isAuthenticated: true })
    window.history.replaceState(null, '', '/market/listings/l1')
  })

  afterEach(() => {
    useAuthStore.setState({ isAuthenticated: false })
  })

  it('is offered to a signed-in buyer, sharing the listing and its page', () => {
    show()
    expect(share()).not.toHaveLength(0)
    expect(state.shared[state.shared.length - 1]?.share()).toEqual({
      text: 'Teapot\n£12.50\n\nHolds four cups.',
      url: window.location.origin + '/market/listings/l1',
    })
  })

  it('is offered to the seller', () => {
    state.account = { id: 's1' }
    show()
    expect(share()).not.toHaveLength(0)
  })

  it('is not offered to an anonymous visitor', () => {
    useAuthStore.setState({ isAuthenticated: false })
    state.account = null
    show()
    expect(screen.getByText('Teapot', { selector: 'h1' })).toBeTruthy()
    expect(share()).toHaveLength(0)
  })

  it('is not offered on a listing no longer for sale', () => {
    state.listing = { ...listing, status: 'sold' }
    show()
    expect(share()).toHaveLength(0)
  })
})
