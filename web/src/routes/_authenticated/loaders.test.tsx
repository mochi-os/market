// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
// The layout's loader asks for the market account beside the layout's code,
// rather than once the layout has mounted. The layout's own refresh and the
// seller pages' guards join that request rather than send their own. Each
// case holds the answer back, so a request seen at all was sent before it
// arrived.
import { useAuthStore } from '@mochi/web'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAccountStore } from '@/stores/account-store'
import { Route as layout } from './route'

const state = vi.hoisted(() => ({
  asked: [] as string[],
  held: [] as (() => void)[],
}))

vi.mock('@/api/accounts', async (original) => {
  const real = await original<typeof import('@/api/accounts')>()
  return {
    ...real,
    accountsApi: {
      ...real.accountsApi,
      get: () => {
        state.asked.push('account')
        return new Promise((resolve) => {
          state.held.push(() => resolve({ seller: 1, onboarded: 1 }))
        })
      },
    },
  }
})

beforeEach(() => {
  state.asked = []
  state.held = []
  useAccountStore.setState({ account: null, isLoading: false, error: null })
})

// Call the layout's loader as the router does.
function load() {
  const { loader } = layout.options as { loader: (match: object) => unknown }
  return loader({ context: {}, params: {} })
}

describe('market route loaders', () => {
  it('the layout asks for the account before it mounts', async () => {
    useAuthStore.setState({ isAuthenticated: true })
    load()
    expect(state.asked).toEqual(['account'])

    // What the layout's effect and the seller guard call once they run.
    const joined = useAccountStore.getState().refresh()
    expect(state.asked).toEqual(['account'])

    for (const answer of state.held) answer()
    await joined
    expect(useAccountStore.getState().isSeller).toBe(true)
  })

  it('the layout asks for nothing for a visitor who is not signed in', () => {
    useAuthStore.setState({ isAuthenticated: false })
    load()
    expect(state.asked).toEqual([])
  })
})
