// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AuditTimeline } from './audit-timeline'

vi.mock('@/api/audit', () => ({
  auditApi: {
    object: vi.fn(),
    all: vi.fn(() =>
      Promise.resolve({
        audit: [
          {
            id: 'a1',
            event: 'e1',
            app: 'market',
            kind: 'order',
            object: 'o1',
            role: '',
            actor: 'staff',
            actor_name: '',
            action: 'order.refunded',
            data: '',
            timestamp: 1700000000,
          },
        ],
      })
    ),
  },
}))

describe('Audit timeline', () => {
  it('names a staff member the Comptroller does not name as staff', async () => {
    render(
      <I18nProvider i18n={i18n}>
        <AuditTimeline kind='order' object='o1' />
      </I18nProvider>
    )
    expect(await screen.findByText(/· Staff$/)).toBeInTheDocument()
  })
})
