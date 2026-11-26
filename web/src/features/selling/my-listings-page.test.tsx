// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Listing } from '@/types'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MyListingsPage } from './my-listings-page'

const state = vi.hoisted(() => ({
  listings: [] as Listing[],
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

  it('shares its title, price and description, and its page here', () => {
    show({
      ...listing,
      price: 1250,
      description: 'Holds four cups.',
    })
    expect(menu()).not.toBeNull()
    expect(state.shared[state.shared.length - 1]?.share()).toEqual({
      text: 'Teapot\n£12.50\n\nHolds four cups.',
      url: window.location.origin + '/market/listings/l1',
    })
  })
})
