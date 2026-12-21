// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
//
// The listing page: its photos for the seller, the auction panel, and a
// subscriber's files.
import type { ImgHTMLAttributes, ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Asset, Auction, Listing } from '@/types'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { useAuthStore } from '@mochi/web'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ListingPage } from './listing-page'

const state = vi.hoisted(() => ({
  listing: null as unknown,
  account: null as { id: string } | null,
  auction: null as unknown,
  assets: [] as unknown[],
  subscription: null as unknown,
  warnings: [] as Array<{ reason: string; created: number }>,
  list: vi.fn(),
  owned: vi.fn(),
  place: vi.fn(),
  download: vi.fn(),
  navigate: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useLoaderData: () => ({
    data: {
      listing: state.listing,
      shipping: [],
      assets: state.assets,
      seller: {
        id: 's1',
        name: 'Seller',
        status: 'active',
        rating: 0,
        reviews: 0,
        sales: 0,
      },
      auction: state.auction,
      bids: [],
      threads: 0,
      my_order: null,
      my_reservation: null,
      my_subscription: state.subscription,
      appeal_pending: false,
      warnings: state.warnings,
    },
    photos: null,
    error: null,
  }),
  useNavigate: () => state.navigate,
  useRouter: () => ({ invalidate: vi.fn() }),
  useParams: () => ({}),
  useSearch: () => ({}),
}))
vi.mock('@mochi/web', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mochi/web')>()),
  toast: { success: state.success, error: state.error, info: vi.fn() },
  // Marks what AssetImage draws: inside the shell it is fetched with the asset
  // token, where a plain <img> goes out with no credential at all.
  AssetImage: ({
    src,
    ...rest
  }: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & {
    src?: string | null
  }) => <img data-asset='' src={src ?? undefined} {...rest} />,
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
vi.mock('@/api/photos', () => ({
  photosApi: { list: state.list, ownedList: state.owned },
}))
vi.mock('@/api/auctions', () => ({ bidsApi: { place: state.place } }))
vi.mock('@/api/assets', () => ({ assetsApi: { download: state.download } }))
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
  price: 1000,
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

function auction(fields: Partial<Auction>): Auction {
  return {
    id: 'a1',
    listing: 'l1',
    reserve: 0,
    instant: 0,
    opens: 0,
    closes: Math.floor(Date.now() / 1000) + 3600,
    bid: 0,
    bids: 0,
    extend: 0,
    extension: 0,
    status: 'active',
    ...fields,
  } as Auction
}

const settle = () => act(() => Promise.resolve())

async function show() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider i18n={i18n}>
        <ListingPage />
      </I18nProvider>
    </QueryClientProvider>
  )
  await settle()
  await settle()
}

beforeEach(() => {
  i18n.load('en', {})
  i18n.activate('en')
  state.listing = listing
  state.account = { id: 'buyer' }
  state.auction = null
  state.assets = []
  state.subscription = null
  state.warnings = []
  state.list.mockReset().mockResolvedValue([{ id: 'p1' }, { id: 'p2' }])
  state.owned.mockReset().mockResolvedValue([{ id: 'p1' }, { id: 'p2' }])
  state.place.mockReset()
  state.download.mockReset().mockResolvedValue(undefined)
  state.navigate.mockReset()
  state.success.mockReset()
  state.error.mockReset()
  useAuthStore.setState({ isAuthenticated: true })
  window.history.replaceState(null, '', '/market/listings/l1')
})

// The public photo events refuse a listing that is held, rejected, removed or
// whose seller is suspended: its seller saw "No image" in place of photos they
// had uploaded.
describe("The seller's own listing's photos", () => {
  it('are listed and drawn through the owned routes', async () => {
    state.account = { id: 's1' }
    state.listing = { ...listing, moderation: 'hold' }
    await show()
    expect(state.owned).toHaveBeenCalledWith('l1')
    expect(state.list).not.toHaveBeenCalled()
    const sources = Array.from(document.querySelectorAll('img')).map(
      (image) => image.getAttribute('src') ?? ''
    )
    expect(sources.some((source) => source.includes('/-/photo/owned/p1'))).toBe(
      true
    )
    expect(sources.filter((source) => /\/-\/photo\/p\d/.test(source))).toEqual(
      []
    )
  })

  it("are a buyer's through the public routes", async () => {
    await show()
    expect(state.list).toHaveBeenCalledWith('l1')
    expect(state.owned).not.toHaveBeenCalled()
  })
})

// A warning from a report staff acted on without notes is stored as the
// report's reason code: the seller reads it in words, and staff's own notes
// as written.
describe("The seller's warnings", () => {
  it('name a report reason by its label', async () => {
    state.account = { id: 's1' }
    state.warnings = [
      { reason: 'spam', created: 1 },
      { reason: 'Photos show a different item.', created: 2 },
    ]
    await show()
    expect(screen.getByText('Spam or scam')).toBeInTheDocument()
    expect(screen.queryByText('spam')).toBeNull()
    expect(
      screen.getByText('Photos show a different item.')
    ).toBeInTheDocument()
  })
})

// A plain <img> in the shell's sandboxed frame reaches the server as an
// anonymous visitor's request, charged to the pool every visitor shares.
describe("A buyer's thumbnail strip", () => {
  it('draws each thumbnail through AssetImage', async () => {
    await show()
    const thumbnails = screen
      .getAllByRole('button', { name: /^View photo \d$/ })
      .map((button) => button.querySelector('img'))
    expect(thumbnails).toHaveLength(2)
    for (const image of thumbnails) {
      expect(image?.hasAttribute('data-asset')).toBe(true)
      expect(image?.getAttribute('src')).toMatch(/\/-\/photo\/p\d\/thumbnail$/)
    }
  })
})

describe('An auction that ended unsold', () => {
  const ended = (fields: Partial<Auction>) => {
    state.listing = { ...listing, pricing: 'auction' }
    state.auction = auction({ status: 'ended_unsold', ...fields })
  }

  it('says no one bid', async () => {
    ended({ bids: 0, has_reserve: false })
    await show()
    expect(screen.getByText('No bids')).toBeInTheDocument()
    expect(screen.queryByText('Reserve not met')).toBeNull()
  })

  it('says the reserve was not met', async () => {
    ended({ bids: 3, has_reserve: true, reserve_met: false })
    await show()
    expect(screen.getByText('Reserve not met')).toBeInTheDocument()
  })

  it('says it ended without a sale otherwise', async () => {
    ended({ bids: 3, has_reserve: false })
    await show()
    expect(screen.getByText('Ended without a sale')).toBeInTheDocument()
    expect(screen.queryByText('Reserve not met')).toBeNull()
  })
})

// The winner's 96 hours ran out: the Comptroller expired the listing and the
// winning bid and takes no payment for it, so nothing offers one.
describe('An auction whose winner did not pay', () => {
  beforeEach(() => {
    state.listing = { ...listing, pricing: 'auction', status: 'expired' }
  })

  it('tells the winner the sale lapsed and offers no payment', async () => {
    state.auction = auction({ status: 'payment_overdue', mine: true })
    await show()
    expect(
      screen.getByText('You did not pay in time, so this sale has lapsed')
    ).toBeInTheDocument()
    expect(screen.queryByText(/Complete payment/)).toBeNull()
    expect(screen.queryByRole('button', { name: /pay/i })).toBeNull()
  })

  it('tells anyone else the buyer did not pay', async () => {
    state.auction = auction({ status: 'payment_overdue', mine: false })
    await show()
    expect(
      screen.getByText('Auction ended — buyer did not pay')
    ).toBeInTheDocument()
  })
})

describe('A live auction', () => {
  beforeEach(() => {
    state.listing = { ...listing, pricing: 'auction' }
  })

  it('counts its bids', async () => {
    state.auction = auction({ bids: 3, bid: 1500 })
    await show()
    expect(screen.getByText('3 bids')).toBeInTheDocument()
    expect(screen.queryByText(/NaN/)).toBeNull()
  })

  // The page's clock says the close has passed, the server's last answer
  // still has it open: the page says it is closing, not "Ended" with nothing
  // under it.
  it('says it is closing while the server still has it open', async () => {
    state.auction = auction({ closes: Math.floor(Date.now() / 1000) - 5 })
    await show()
    expect(screen.getByText('Auction is closing…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument()
    expect(screen.queryByText('Ended')).toBeNull()
    expect(screen.queryByLabelText(/Your bid/)).toBeNull()
  })

  it('says nothing of a count a Comptroller does not send', async () => {
    state.auction = auction({ bids: undefined })
    await show()
    expect(screen.queryByText(/NaN/)).toBeNull()
    expect(screen.queryByText(/^(NaN|\d+) bids?$/)).toBeNull()
  })

  const bid = (amount: string, ceiling = '') => {
    fireEvent.change(screen.getByLabelText(/Your bid/), {
      target: { value: amount },
    })
    if (ceiling) {
      fireEvent.change(screen.getByLabelText('Maximum bid (optional)'), {
        target: { value: ceiling },
      })
    }
    fireEvent.click(screen.getByRole('button', { name: 'Place bid' }))
  }

  // A bid that reaches the buy-now price is a binding purchase at that price.
  it('asks before a bid that reaches the buy-now price', async () => {
    state.auction = auction({ instant: 5000 })
    await show()
    bid('60')
    await settle()
    expect(state.place).not.toHaveBeenCalled()
    expect(screen.getByText('Buy it now?')).toBeInTheDocument()
  })

  it('asks before a maximum that reaches the buy-now price', async () => {
    state.auction = auction({ instant: 5000 })
    await show()
    bid('20', '50')
    await settle()
    expect(state.place).not.toHaveBeenCalled()
    expect(screen.getByText('Buy it now?')).toBeInTheDocument()
  })

  it('sends the bid once confirmed and goes to checkout', async () => {
    state.auction = auction({ instant: 5000 })
    state.place.mockResolvedValue({ bid: { id: 'b1' }, instant: true })
    await show()
    bid('60')
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Buy now' }))
    await settle()
    expect(state.place).toHaveBeenCalledWith({
      auction: 'a1',
      amount: 6000,
      ceiling: 0,
    })
    expect(state.success).toHaveBeenCalledWith(
      'Purchase confirmed — complete payment'
    )
    expect(state.success).not.toHaveBeenCalledWith('Bid placed')
    expect(state.navigate).toHaveBeenCalled()
  })

  it('sends a bid under the buy-now price at once', async () => {
    state.auction = auction({ instant: 5000 })
    state.place.mockResolvedValue({ bid: { id: 'b1' } })
    await show()
    bid('20')
    await settle()
    expect(screen.queryByText('Buy it now?')).toBeNull()
    expect(state.place).toHaveBeenCalledWith({
      auction: 'a1',
      amount: 2000,
      ceiling: 0,
    })
    expect(state.success).toHaveBeenCalledWith('Bid placed')
  })

  it('treats any answer that bought the item as the purchase', async () => {
    state.auction = auction({})
    state.place.mockResolvedValue({ bid: { id: 'b1' }, instant: true })
    await show()
    bid('20')
    await settle()
    expect(state.success).toHaveBeenCalledWith(
      'Purchase confirmed — complete payment'
    )
    expect(state.navigate).toHaveBeenCalled()
  })
})

describe("A subscription listing's files", () => {
  const asset: Asset = {
    id: 'f1',
    listing: 'l1',
    hosting: 'local',
    filename: 'issue-1.pdf',
    size: 2048,
    mime: 'application/pdf',
    position: 0,
  }

  beforeEach(() => {
    state.listing = { ...listing, type: 'digital', pricing: 'subscription' }
    state.assets = [asset]
  })

  it('download for a subscriber the Comptroller says is entitled', async () => {
    state.subscription = { id: 'sub1', status: 'past_due', entitled: true }
    await show()
    fireEvent.click(screen.getByRole('button', { name: 'Download' }))
    await settle()
    expect(state.download).toHaveBeenCalledWith('f1', 'issue-1.pdf', 'local')
  })

  it('offer no download to a subscriber whose access has lapsed', async () => {
    state.subscription = { id: 'sub1', status: 'active', entitled: false }
    await show()
    expect(screen.getByText('issue-1.pdf')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull()
  })

  it('offer no download to a visitor who is not subscribed', async () => {
    await show()
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull()
  })
})
