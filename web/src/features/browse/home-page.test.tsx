// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Listing } from '@/types'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HomePage } from './home-page'

const state = vi.hoisted(() => ({
  search: vi.fn(),
  error: vi.fn(),
  loaded: null as unknown as Record<string, unknown>,
  // The router's search, one object as the router keeps it between renders.
  route: {} as Record<string, unknown>,
  // The list's end is in view: every observer is told so as it starts.
  observers: [] as Array<() => void>,
}))

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useLoaderData: () => state.loaded,
  useSearch: () => state.route,
  useNavigate: () => vi.fn(),
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}))
vi.mock('@/api/listings', () => ({
  listingsApi: { search: state.search },
}))
vi.mock('@/lib/recently-viewed', () => ({
  getRecentlyViewed: () => Promise.resolve([]),
  clearRecentlyViewed: vi.fn(),
  setRecentlyViewedList: vi.fn(),
}))
vi.mock('@/components/shared/listing-card', () => ({
  ListingCardFromSearch: ({ listing }: { listing: Listing }) => (
    <p>{listing.title}</p>
  ),
}))
vi.mock('@mochi/web', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mochi/web')>()),
  toast: { error: state.error },
}))

function listing(id: string): Listing {
  return { id, title: `Listing ${id}`, status: 'active' } as Listing
}

class Observer {
  private connected = true
  constructor(private callback: IntersectionObserverCallback) {}
  observe() {
    const fire = () => {
      if (!this.connected) return
      this.callback(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver
      )
    }
    state.observers.push(fire)
    fire()
  }
  disconnect() {
    this.connected = false
  }
  unobserve() {}
}

const settle = () => act(() => Promise.resolve())

beforeEach(() => {
  state.search.mockReset()
  state.error.mockReset()
  state.observers = []
  state.route = {}
  vi.stubGlobal('IntersectionObserver', Observer)
  state.loaded = {
    results: {
      listings: [listing('a')],
      total: 3,
      limit: 24,
      offset: 0,
      next: 'c1',
    },
    categories: [],
    error: null,
  }
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const client = new QueryClient()

function tree() {
  return (
    <QueryClientProvider client={client}>
      <I18nProvider i18n={i18n}>
        <HomePage />
      </I18nProvider>
    </QueryClientProvider>
  )
}

function show() {
  return render(tree())
}

describe('Home listings', () => {
  it('asks for the listings after the last one it holds', async () => {
    state.search.mockResolvedValue({
      listings: [listing('b'), listing('c')],
      total: 3,
      next: '',
    })
    show()
    await settle()
    expect(state.search).toHaveBeenCalledTimes(1)
    expect(state.search).toHaveBeenCalledWith({
      sort: 'recent',
      page: 2,
      limit: 24,
      after: 'c1',
    })
    expect(screen.getByText('Listing c')).toBeInTheDocument()
  })

  it('stops asking after a page fails, until the reader retries', async () => {
    state.search.mockRejectedValue(new Error('Comptroller unreachable'))
    show()
    await settle()
    await settle()
    for (const fire of state.observers) act(() => fire())
    await settle()
    expect(state.search).toHaveBeenCalledTimes(1)
    expect(state.error).toHaveBeenCalledTimes(1)
    state.search.mockResolvedValue({
      listings: [listing('b')],
      total: 3,
      next: '',
    })
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await settle()
    expect(state.search).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Listing b')).toBeInTheDocument()
  })

  it('keeps a new search when a page of the earlier one lands after it', async () => {
    let release: (answer: unknown) => void = () => {}
    state.search.mockResolvedValue({
      listings: [listing('y')],
      total: 2,
      next: '',
    })
    state.search.mockImplementationOnce(
      () => new Promise((resolve) => (release = resolve))
    )
    const view = show()
    await settle()
    expect(state.search).toHaveBeenCalledTimes(1)

    // The reader changes the search while the second page is being read.
    state.route = { query: 'lamp' }
    state.loaded = {
      results: {
        listings: [listing('x')],
        total: 2,
        limit: 24,
        offset: 0,
        next: 'x1',
      },
      categories: [],
      error: null,
    }
    view.rerender(tree())
    await settle()
    for (const fire of state.observers) act(() => fire())
    await settle()

    release({ listings: [listing('b'), listing('c')], total: 3, next: '' })
    await settle()

    expect(screen.getByText('Listing x')).toBeInTheDocument()
    expect(screen.getByText('Listing y')).toBeInTheDocument()
    expect(screen.queryByText('Listing a')).not.toBeInTheDocument()
    expect(screen.queryByText('Listing b')).not.toBeInTheDocument()
    expect(screen.queryByText('Listing c')).not.toBeInTheDocument()
    // The new search's next page was asked with its own filters and cursor,
    // not held back by the earlier search's page in flight.
    expect(state.search).toHaveBeenLastCalledWith({
      sort: 'recent',
      query: 'lamp',
      page: 2,
      limit: 24,
      after: 'x1',
    })
  })
})

// Inside the shell the frame's own address can stay on the page it was loaded
// with, so it is not the route.
describe('Home filters', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/market/?query=stale&min=9900')
  })
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it("asks for the next page with the router's filters", async () => {
    state.route = { query: 'lamp', category: '3' }
    state.search.mockResolvedValue({ listings: [], total: 1, next: '' })
    show()
    await settle()
    expect(state.search).toHaveBeenCalledWith({
      sort: 'recent',
      query: 'lamp',
      category: '3',
      page: 2,
      limit: 24,
      after: 'c1',
    })
  })

  it("seeds the search box and the price range from the router's filters", async () => {
    state.route = { query: 'lamp', currency: 'gbp', min: 500, max: 2500 }
    state.search.mockResolvedValue({ listings: [], total: 1, next: '' })
    show()
    await settle()
    expect(
      screen.getByPlaceholderText('Search listings, categories, sellers')
    ).toHaveValue('lamp')
    fireEvent.click(screen.getByRole('button', { name: 'Price range' }))
    expect(screen.getByPlaceholderText('Min')).toHaveValue(5)
    expect(screen.getByPlaceholderText('Max')).toHaveValue(25)
  })
})

// A translator sees each title whole, the kind inside its sentence.
describe('Home empty result title', () => {
  beforeEach(() => {
    state.loaded = {
      results: { listings: [], total: 0, limit: 24, offset: 0, next: '' },
      categories: [{ id: 3, name: 'Books' }],
      error: null,
    }
  })

  it.each([
    [{ type: 'digital', category: '3' }, 'No digital listings in Books'],
    [{ type: 'physical' }, 'No physical listings'],
    [
      { pricing: 'pwyw', category: '3' },
      'No pay-what-you-want listings in Books',
    ],
    [{ pricing: 'auction' }, 'No auction listings'],
    [{ category: '3' }, 'No listings in Books'],
  ])('names %o as one sentence', async (route, title) => {
    state.route = route
    show()
    await settle()
    expect(screen.getByText(title)).toBeInTheDocument()
  })
})
