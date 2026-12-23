// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Asset, Listing, Photo, ShippingOption } from '@/types'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { toast, useAuthStore } from '@mochi/web'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rememberRelist } from '@/lib/relist'
import { EditListingPage } from './edit-listing-page'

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
  moderation: '',
  moderator: '',
  moderated: 0,
  notes: '',
  status: 'draft',
  created: 0,
  updated: 0,
}

const digital: Listing = { ...listing, id: 'l2', type: 'digital' }

const manual: Asset = {
  id: 'a1',
  listing: 'l2',
  hosting: 'local',
  filename: 'manual.pdf',
  size: 1024,
  mime: 'application/pdf',
  position: 0,
}

const cover: Photo = {
  id: 'p1',
  object: 'l2',
  name: 'cover.jpg',
  size: 2048,
  content_type: 'image/jpeg',
  rank: 0,
  created: 0,
  image: true,
}

const api = vi.hoisted(() => ({
  update: vi.fn(),
  remove: vi.fn(),
  shipping: vi.fn(),
  removeAsset: vi.fn(),
  uploadAsset: vi.fn(),
  uploadPhoto: vi.fn(),
  publish: vi.fn(),
}))

// Whether the seller may publish.
const seller = vi.hoisted(() => ({ onboarded: false }))

// What the route loader hands the page; a test swaps it before rendering.
const loaded = vi.hoisted(() => ({
  detail: null as {
    listing: Listing
    assets: Asset[]
    shipping: ShippingOption[]
  } | null,
  photos: [] as Photo[],
}))

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useLoaderData: () => ({
    detail: loaded.detail ?? { listing, assets: [], shipping: [] },
    photos: loaded.photos,
    error: null,
  }),
  useNavigate: () => vi.fn(),
  useRouter: () => ({ invalidate: vi.fn() }),
  useSearch: () => ({}),
}))
// The place search it holds asks a query client for its results.
vi.mock('@mochi/web', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mochi/web')>()),
  PlacePicker: () => null,
}))
// A save sent with keepalive goes out for real, to the stubbed fetch.
vi.mock('@/api/listings', async (importOriginal) => {
  const { listingsApi } =
    await importOriginal<typeof import('@/api/listings')>()
  return {
    listingsApi: {
      update: (...args: Parameters<typeof listingsApi.update>) =>
        args[1] ? listingsApi.update(...args) : api.update(args[0]),
      delete: api.remove,
      publish: (params: Record<string, unknown>) => api.publish(params),
    },
    categoriesApi: { list: () => Promise.resolve([]) },
  }
})
vi.mock('@/api/shipping', async (importOriginal) => {
  const { shippingApi } =
    await importOriginal<typeof import('@/api/shipping')>()
  return {
    shippingApi: {
      set: (...args: Parameters<typeof shippingApi.set>) =>
        args[2] ? shippingApi.set(...args) : api.shipping(args[0], args[1]),
      regions: () =>
        Promise.resolve({
          countries: ['DE', 'FR', 'GB'],
          groups: { world: [], europe: ['DE', 'FR', 'GB'] },
        }),
    },
  }
})
vi.mock('@/api/accounts', () => ({
  accountsApi: { fees: () => Promise.resolve(null) },
}))
// The thumbnail never arrives, so the tile keeps its placeholder.
vi.mock('@/api/photos', () => ({
  photosApi: {
    ownedBlob: () => new Promise<Blob>(() => {}),
    upload: api.uploadPhoto,
  },
}))
vi.mock('@/api/assets', () => ({
  assetsApi: { remove: api.removeAsset, upload: api.uploadAsset },
}))
vi.mock('@/stores/account-store', () => ({
  useAccountStore: () => ({ account: null, isOnboarded: seller.onboarded }),
}))
vi.mock('./use-stripe-connect', () => ({
  useStripeConnect: () => ({ connecting: false, connect: vi.fn() }),
}))

function show() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider i18n={i18n}>
        <EditListingPage />
      </I18nProvider>
    </QueryClientProvider>
  )
}

function retitle(title: string) {
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: title },
  })
}

// Lets queued promises run: the save queue, and a request answering.
const settle = () => act(() => Promise.resolve())

const saved = () =>
  api.update.mock.calls.map((call) => (call[0] as { title: string }).title)

const answered = (status: number) =>
  new Response(JSON.stringify({ data: {} }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

const fetched = vi.fn<typeof fetch>()

beforeEach(() => {
  sessionStorage.clear()
  seller.onboarded = false
  api.publish.mockReset().mockResolvedValue({ moderation: 'approved' })
  api.update.mockReset().mockResolvedValue({})
  api.remove.mockReset().mockResolvedValue({})
  api.shipping.mockReset().mockResolvedValue({})
  api.removeAsset.mockReset().mockResolvedValue({})
  api.uploadAsset.mockReset().mockResolvedValue({ ...manual, id: 'a2' })
  api.uploadPhoto.mockReset().mockResolvedValue({ ...cover, id: 'p2' })
  loaded.detail = null
  loaded.photos = []
  fetched.mockReset().mockImplementation(async () => answered(200))
  vi.stubGlobal('fetch', fetched)
  useAuthStore.setState({ token: 'secret' })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  useAuthStore.setState({ token: '' })
})

function sent() {
  return fetched.mock.calls.map(([url, init]) => ({
    url,
    keepalive: init?.keepalive,
    method: init?.method,
    authorization: new Headers(init?.headers).get('Authorization') ?? undefined,
    body: JSON.parse(init?.body as string) as Record<string, unknown>,
  }))
}

function hide() {
  const visibility = vi
    .spyOn(document, 'visibilityState', 'get')
    .mockReturnValue('hidden')
  document.dispatchEvent(new Event('visibilitychange'))
  visibility.mockRestore()
}

describe('Listing editor autosave', () => {
  it('saves an edit left within the debounce', async () => {
    const view = show()
    retitle('Teapot, blue')
    expect(api.update).not.toHaveBeenCalled()
    view.unmount()
    await settle()
    expect(saved()).toEqual(['Teapot, blue'])
  })

  it('saves nothing on leaving when nothing was edited', async () => {
    const view = show()
    view.unmount()
    await settle()
    expect(api.update).not.toHaveBeenCalled()
  })

  it('does not save again on leaving after the debounce has saved', async () => {
    vi.useFakeTimers()
    const view = show()
    retitle('Teapot, blue')
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(saved()).toEqual(['Teapot, blue'])
    view.unmount()
    await settle()
    expect(saved()).toEqual(['Teapot, blue'])
  })

  it('queues the flush behind a save in flight', async () => {
    vi.useFakeTimers()
    let answer = () => {}
    api.update.mockImplementationOnce(
      () => new Promise<void>((resolve) => (answer = resolve))
    )
    const view = show()
    retitle('Teapot, blue')
    await act(() => vi.advanceTimersByTimeAsync(1000))
    retitle('Teapot, green')
    view.unmount()
    await settle()
    // The flush waits for the save it would race.
    expect(saved()).toEqual(['Teapot, blue'])
    answer()
    await settle()
    await settle()
    expect(saved()).toEqual(['Teapot, blue', 'Teapot, green'])
  })

  it('saves nothing on leaving a draft it deleted', async () => {
    const view = show()
    retitle('Teapot, blue')
    // The header draws its actions once per breakpoint.
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete draft' })[0])
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await settle()
    expect(api.remove).toHaveBeenCalledTimes(1)
    view.unmount()
    await settle()
    expect(api.update).not.toHaveBeenCalled()
  })
})

// The shell's back, forward and cross-app links, and closing the tab, take the
// page without unmounting it.
describe('Listing editor leaving without unmounting', () => {
  it('sends an unsaved edit with keepalive as the page goes', async () => {
    show()
    retitle('Teapot, blue')
    window.dispatchEvent(new Event('pagehide'))
    await settle()
    expect(sent()).toEqual([
      {
        url: '/market/-/listings/update',
        keepalive: true,
        method: 'POST',
        authorization: 'Bearer secret',
        body: expect.objectContaining({ id: 'l1', title: 'Teapot, blue' }),
      },
    ])
    expect(api.update).not.toHaveBeenCalled()
  })

  it('lets a slow save run on while the page stays open', async () => {
    // The browser finishes a keepalive save after the page has gone; one the
    // page outlives must not be cut off by the client's usual 30 s either.
    vi.useFakeTimers()
    fetched.mockImplementation(() => new Promise<Response>(() => {}))
    show()
    retitle('Teapot, blue')
    window.dispatchEvent(new Event('pagehide'))
    await settle()
    await act(() => vi.advanceTimersByTimeAsync(60000))
    expect(fetched).toHaveBeenCalledTimes(1)
    expect(fetched.mock.calls[0][1]?.signal?.aborted).toBe(false)
  })

  it('sends what the autosave sends', async () => {
    const view = show()
    retitle('Teapot, blue')
    window.dispatchEvent(new Event('pagehide'))
    await settle()
    retitle('Teapot, green')
    retitle('Teapot, blue')
    view.unmount()
    await settle()
    expect(sent()[0].body).toEqual(api.update.mock.calls[0][0])
  })

  it('sends it once, with nothing more when the page unmounts', async () => {
    const view = show()
    retitle('Teapot, blue')
    window.dispatchEvent(new Event('pagehide'))
    window.dispatchEvent(new Event('pagehide'))
    await settle()
    view.unmount()
    await settle()
    expect(fetched).toHaveBeenCalledTimes(1)
    expect(api.update).not.toHaveBeenCalled()
  })

  it('sends nothing when nothing was edited', async () => {
    show()
    window.dispatchEvent(new Event('pagehide'))
    await settle()
    expect(fetched).not.toHaveBeenCalled()
  })

  it('sends nothing after the autosave has saved', async () => {
    vi.useFakeTimers()
    show()
    retitle('Teapot, blue')
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(saved()).toEqual(['Teapot, blue'])
    window.dispatchEvent(new Event('pagehide'))
    await settle()
    expect(fetched).not.toHaveBeenCalled()
  })

  it('sends an unsaved edit with keepalive when the page is hidden', async () => {
    show()
    retitle('Teapot, blue')
    hide()
    await settle()
    await settle()
    expect(sent()).toMatchObject([
      { keepalive: true, body: { title: 'Teapot, blue' } },
    ])
  })

  it('keeps the edit unsaved when the send fails, for the next save', async () => {
    fetched.mockImplementation(async () => answered(500))
    const view = show()
    retitle('Teapot, blue')
    hide()
    await settle()
    await settle()
    await settle()
    expect(fetched).toHaveBeenCalledTimes(1)
    view.unmount()
    await settle()
    expect(saved()).toEqual(['Teapot, blue'])
  })
})

describe('Listing editor asset delete', () => {
  beforeEach(() => {
    loaded.detail = { listing: digital, assets: [manual], shipping: [] }
  })

  it('asks before deleting the file a buyer pays for', async () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Delete asset' }))
    expect(api.removeAsset).not.toHaveBeenCalled()
    expect(await screen.findByText('Delete asset?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await settle()
    expect(api.removeAsset).toHaveBeenCalledWith('a1')
    expect(screen.queryByText('manual.pdf')).toBeNull()
  })

  it('keeps the file when the confirm is cancelled', async () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Delete asset' }))
    await screen.findByText('Delete asset?')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await settle()
    expect(api.removeAsset).not.toHaveBeenCalled()
    expect(screen.getByText('manual.pdf')).toBeInTheDocument()
  })

  // jsdom evaluates neither hover nor `(hover: none)`, so the classes are the
  // only thing that says the button shows on a touch screen and on focus.
  it('shows the delete button on touch and on keyboard focus', () => {
    show()
    const { className } = screen.getByRole('button', { name: 'Delete asset' })
    expect(className).toContain('[@media(hover:none)]:opacity-100')
    expect(className).toContain('focus-visible:opacity-100')
  })

  // The photo button sits on the photo itself, so on touch it also needs a
  // backing or the icon is lost against the picture.
  it('shows the photo delete button on touch, with a backing', () => {
    loaded.photos = [cover]
    show()
    const { className } = screen.getByRole('button', { name: 'Delete photo' })
    expect(className).toContain('[@media(hover:none)]:opacity-100')
    expect(className).toContain('[@media(hover:none)]:bg-background/80')
    expect(className).toContain('focus-visible:opacity-100')
  })
})

// The Comptroller holds a digital asset of at most 100 MB and would refuse a
// larger one only after the whole upload.
describe('Listing editor asset upload', () => {
  beforeEach(() => {
    loaded.detail = { listing: digital, assets: [], shipping: [] }
  })

  // A file of the given size without its bytes.
  const file = (name: string, size: number) => {
    const value = new File(['x'], name, { type: 'application/pdf' })
    Object.defineProperty(value, 'size', { value: size })
    return value
  }

  const choose = (...files: File[]) => {
    const input = Array.from(
      document.querySelectorAll<HTMLInputElement>('input[type=file]')
    ).find((candidate) => !candidate.accept)
    if (!input) throw new Error('no asset input')
    fireEvent.change(input, { target: { files } })
  }

  it('refuses a file over 100 MB before sending it, naming the limit', async () => {
    const error = vi.spyOn(toast, 'error')
    show()
    choose(file('film.mp4', 100 * 1024 * 1024 + 1))
    await settle()
    expect(api.uploadAsset).not.toHaveBeenCalled()
    expect(error).toHaveBeenCalledWith(
      expect.stringMatching(
        /^film\.mp4 is too large\. A file can be at most 100\b.*MB\.$/
      )
    )
    error.mockRestore()
  })

  it('sends a file of 100 MB, and the others chosen with a larger one', async () => {
    const error = vi.spyOn(toast, 'error')
    show()
    choose(
      file('film.mp4', 100 * 1024 * 1024 + 1),
      file('book.pdf', 100 * 1024 * 1024)
    )
    await settle()
    await settle()
    expect(api.uploadAsset).toHaveBeenCalledTimes(1)
    expect((api.uploadAsset.mock.calls[0][1] as File).name).toBe('book.pdf')
    expect(error).toHaveBeenCalledTimes(1)
    error.mockRestore()
  })
})

// The Comptroller holds a listing photo of at most 10 MB and would refuse a
// larger one only after the whole upload.
describe('Listing editor photo upload', () => {
  beforeEach(() => {
    loaded.detail = { listing: digital, assets: [], shipping: [] }
  })

  // A photo of the given size without its bytes.
  const file = (name: string, size: number) => {
    const value = new File(['x'], name, { type: 'image/jpeg' })
    Object.defineProperty(value, 'size', { value: size })
    return value
  }

  const choose = (...files: File[]) => {
    const input = document.querySelector<HTMLInputElement>(
      'input[type=file][accept="image/*"]'
    )
    if (!input) throw new Error('no photo input')
    fireEvent.change(input, { target: { files } })
  }

  // THE POINT: a photo over 10 MB is never sent.
  it('refuses a photo over 10 MB before sending it, naming the limit', async () => {
    const error = vi.spyOn(toast, 'error')
    show()
    choose(file('poster.jpg', 10 * 1024 * 1024 + 1))
    await settle()
    expect(api.uploadPhoto).not.toHaveBeenCalled()
    expect(error).toHaveBeenCalledWith(
      expect.stringMatching(
        /^poster\.jpg is too large\. A file can be at most 10\b.*MB\.$/
      )
    )
    error.mockRestore()
  })

  // CONTROL: a photo of 10 MB, chosen with a larger one, is still sent.
  it('sends a photo of 10 MB, and the others chosen with a larger one', async () => {
    const error = vi.spyOn(toast, 'error')
    show()
    choose(
      file('poster.jpg', 10 * 1024 * 1024 + 1),
      file('front.jpg', 10 * 1024 * 1024)
    )
    await settle()
    await settle()
    expect(api.uploadPhoto).toHaveBeenCalledTimes(1)
    expect((api.uploadPhoto.mock.calls[0][1] as File).name).toBe('front.jpg')
    expect(error).toHaveBeenCalledTimes(1)
    error.mockRestore()
  })
})

// Why Publish is disabled, in the seller's language: never a field's key, and
// never an empty "Missing:".
describe('Listing editor publish reason', () => {
  const publish = () => screen.getAllByRole('button', { name: 'Publish' })[0]

  it('names a missing field by its label', () => {
    seller.onboarded = true
    loaded.detail = {
      listing: { ...listing, title: '' },
      assets: [],
      shipping: [],
    }
    show()
    expect(publish()).toBeDisabled()
    expect(publish()).toHaveAttribute('title', 'Missing: Title')
  })

  it('says which auction price is wrong when nothing is missing', () => {
    seller.onboarded = true
    loaded.detail = {
      listing: { ...listing, pricing: 'auction', price: 500 },
      assets: [],
      shipping: [],
    }
    show()
    fireEvent.change(screen.getByLabelText(/^Reserve price/), {
      target: { value: '3' },
    })
    expect(publish()).toBeDisabled()
    expect(publish()).toHaveAttribute(
      'title',
      'Reserve price must be higher than the starting bid.'
    )
  })
})

// A listing is shared from its menu once it is for sale; publishing names no
// accounts on other networks for it to go to.
describe('Listing publish accounts', () => {
  it('are not offered or sent', async () => {
    seller.onboarded = true
    show()
    fireEvent.click(screen.getAllByRole('button', { name: 'Publish' })[0])
    await settle()
    await settle()
    expect(screen.queryByText('Also post to')).toBeNull()
    const buttons = screen.getAllByRole('button', { name: 'Publish' })
    fireEvent.click(buttons[buttons.length - 1])
    await settle()
    expect(api.publish).toHaveBeenCalledTimes(1)
    expect(api.publish.mock.calls[0][0]).not.toHaveProperty('accounts')
  })
})

describe('Listing editor stock', () => {
  const saved = () =>
    api.update.mock.calls[api.update.mock.calls.length - 1][0] as {
      type: string
      quantity: number
    }

  it('gives a listing turned digital unlimited stock', async () => {
    vi.useFakeTimers()
    show()
    fireEvent.click(screen.getByRole('radio', { name: 'Digital' }))
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(saved()).toMatchObject({ type: 'digital', quantity: 0 })
  })

  it('gives the count back when it is turned physical again', async () => {
    vi.useFakeTimers()
    show()
    fireEvent.click(screen.getByRole('radio', { name: 'Digital' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Physical' }))
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(saved()).toMatchObject({ type: 'physical', quantity: 1 })
  })

  it('leaves stock the seller set when the listing turns digital', async () => {
    vi.useFakeTimers()
    show()
    fireEvent.change(screen.getByLabelText('Stock'), {
      target: { value: '4' },
    })
    fireEvent.click(screen.getByRole('radio', { name: 'Digital' }))
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(saved()).toMatchObject({ type: 'digital', quantity: 4 })
  })
})

describe('Listing editor relisted auction', () => {
  it('publishes with the anti-sniping setting of the auction relisted', async () => {
    seller.onboarded = true
    loaded.detail = {
      listing: { ...listing, pricing: 'auction', price: 500 },
      assets: [],
      shipping: [],
    }
    rememberRelist(
      'l1',
      {
        reserve: 1000,
        instant: 0,
        opens: 0,
        closes: 7 * 86400,
        extend: 0,
        extension: 15,
      },
      ['1', '3', '5', '7', '10', '14']
    )
    show()
    fireEvent.click(screen.getAllByRole('button', { name: 'Publish' })[0])
    await settle()
    await settle()
    const buttons = screen.getAllByRole('button', { name: 'Publish' })
    fireEvent.click(buttons[buttons.length - 1])
    await settle()
    expect(api.publish.mock.calls[0][0]).toMatchObject({
      reserve: 1000,
      extend: 0,
      extension: 15,
    })
  })
})

describe('Listing editor shipping regions', () => {
  const zone: ShippingOption = {
    id: 'z1',
    listing: 'l1',
    region: 'Mainland only',
    price: 500,
    currency: 'gbp',
    days: '',
    notes: '',
  }

  it('shows a region stored as free text as it was written', () => {
    loaded.detail = {
      listing: { ...listing, shipping: 1 },
      assets: [],
      shipping: [zone],
    }
    show()
    expect(screen.getByRole('combobox', { name: 'Region' })).toHaveTextContent(
      'Mainland only'
    )
  })

  it('offers the groups first, then the countries by name, and saves a code', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    loaded.detail = {
      listing: { ...listing, shipping: 1 },
      assets: [],
      shipping: [zone],
    }
    show()
    fireEvent.click(screen.getByRole('combobox', { name: 'Region' }))
    await screen.findByRole('option', { name: 'Germany' })
    expect(
      screen.getAllByRole('option').map((option) => option.textContent)
    ).toEqual([
      'Worldwide',
      'Europe',
      'European Union',
      'European Economic Area',
      'North America',
      'South America',
      'Latin America',
      'Middle East',
      'Africa',
      'Asia',
      'Oceania',
      'Asia-Pacific',
      'France',
      'Germany',
      'United Kingdom',
    ])
    fireEvent.click(screen.getByRole('option', { name: 'Germany' }))
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(api.shipping).toHaveBeenCalledWith('l1', [
      expect.objectContaining({ region: 'DE' }),
    ])
  })
})

// Publishing takes the draft as the server holds it, so one whose last edit
// failed to save went on sale without it.
describe('Listing editor publish after a save', () => {
  const publish = () =>
    fireEvent.click(screen.getAllByRole('button', { name: 'Publish' })[0])
  const dialog = () => screen.queryByRole('dialog')

  beforeEach(() => {
    seller.onboarded = true
  })

  it('does not go on when the edit is not saved, and does once it is', async () => {
    api.update.mockRejectedValueOnce(new Error('offline'))
    show()
    retitle('Teapot, blue')
    publish()
    await settle()
    await settle()
    expect(saved()).toEqual(['Teapot, blue'])
    expect(dialog()).toBeNull()

    publish()
    await settle()
    await settle()
    expect(saved()).toEqual(['Teapot, blue', 'Teapot, blue'])
    expect(dialog()).not.toBeNull()
  })

  it('saves an edit made while the save ran before going on', async () => {
    let answer = () => {}
    api.update.mockImplementationOnce(
      () => new Promise<void>((resolve) => (answer = resolve))
    )
    show()
    retitle('Teapot, blue')
    publish()
    await settle()
    retitle('Teapot, green')
    expect(dialog()).toBeNull()
    answer()
    await settle()
    await settle()
    await settle()
    expect(saved()).toEqual(['Teapot, blue', 'Teapot, green'])
    expect(dialog()).not.toBeNull()
  })
})
