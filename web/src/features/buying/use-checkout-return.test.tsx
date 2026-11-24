// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { StrictMode, type ReactNode } from 'react'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCheckoutReturn } from './use-checkout-return'

const mocks = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  confirm: vi.fn(),
  invalidate: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useSearch: () => mocks.search,
  useRouter: () => ({ invalidate: mocks.invalidate }),
}))
vi.mock('@mochi/web', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mochi/web')>()),
  toast: { success: mocks.success, info: mocks.info, error: mocks.error },
}))
vi.mock('@/api/orders', () => ({
  checkoutApi: { confirm: mocks.confirm },
}))

function wrapper({ children }: { children: ReactNode }) {
  return (
    <StrictMode>
      <I18nProvider i18n={i18n}>{children}</I18nProvider>
    </StrictMode>
  )
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

beforeEach(() => {
  i18n.loadAndActivate({ locale: 'en', messages: {} })
  window.history.replaceState(
    null,
    '',
    '/market/purchases?paid=1&session=cs_test_1'
  )
})

afterEach(() => {
  vi.clearAllMocks()
  mocks.search = {}
})

// Stripe's success_url says only that the buyer came back. What Stripe says of
// the session decides the message, and a paid one is read again so the new
// order is in the list.
describe('a return from Stripe Checkout', () => {
  it('confirms the session once and says the order was placed', async () => {
    mocks.search = { paid: 1, session: 'cs_test_1' }
    mocks.confirm.mockResolvedValue({
      status: 'paid',
      order: 'o1',
      subscription: '',
    })
    renderHook(() => useCheckoutReturn('Order placed'), { wrapper })
    await waitFor(() => expect(mocks.success).toHaveBeenCalled())
    expect(mocks.confirm).toHaveBeenCalledTimes(1)
    expect(mocks.confirm).toHaveBeenCalledWith('cs_test_1')
    expect(mocks.success).toHaveBeenCalledWith('Order placed')
    expect(mocks.invalidate).toHaveBeenCalled()
    expect(mocks.error).not.toHaveBeenCalled()
  })

  it('says a delayed payment is still processing', async () => {
    mocks.search = { session: 'cs_test_1' }
    mocks.confirm.mockResolvedValue({
      status: 'processing',
      order: '',
      subscription: '',
    })
    renderHook(() => useCheckoutReturn('Order placed'), { wrapper })
    await waitFor(() => expect(mocks.info).toHaveBeenCalled())
    expect(mocks.info).toHaveBeenCalledWith('Payment processing')
    expect(mocks.success).not.toHaveBeenCalled()
  })

  it.each(['unpaid', 'expired'])(
    'says a session Stripe answers %s was not paid',
    async (status) => {
      mocks.search = { session: 'cs_test_1' }
      mocks.confirm.mockResolvedValue({ status, order: '', subscription: '' })
      renderHook(() => useCheckoutReturn('Order placed'), { wrapper })
      await waitFor(() => expect(mocks.error).toHaveBeenCalled())
      expect(mocks.error).toHaveBeenCalledWith('Payment not completed')
      expect(mocks.success).not.toHaveBeenCalled()
      expect(mocks.invalidate).not.toHaveBeenCalled()
    }
  )

  it('takes the session and paid out of the address', async () => {
    mocks.search = { paid: 1, session: 'cs_test_1' }
    mocks.confirm.mockResolvedValue({
      status: 'paid',
      order: 'o1',
      subscription: '',
    })
    renderHook(() => useCheckoutReturn('Order placed'), { wrapper })
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalled())
    expect(window.location.search).toBe('')
  })

  it('claims nothing for a bare paid=1', async () => {
    mocks.search = { paid: 1 }
    renderHook(() => useCheckoutReturn('Order placed'), { wrapper })
    await flush()
    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(mocks.success).not.toHaveBeenCalled()
  })
})
