// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { createFileRoute } from '@tanstack/react-router'
import { useAuthStore } from '@mochi/web'
import { useAccountStore } from '@/stores/account-store'
import { MarketLayout } from '@/components/layout/market-layout'

export const Route = createFileRoute('/_authenticated')({
  beforeLoad: async () => {
    const store = useAuthStore.getState()
    if (!store.isInitialized) {
      await store.initialize()
    }
  },
  // The market account, which decides the sidebar's seller links, asked for
  // beside the layout's code rather than once the layout has mounted. Not
  // awaited: the layout and the seller pages' guards join it. Only for a
  // signed-in user, as in MarketLayout: accounts/get needs a token.
  loader: () => {
    if (useAuthStore.getState().isAuthenticated) {
      void useAccountStore.getState().refresh()
    }
  },
  component: MarketLayout,
})
