// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeePreview } from './fee-preview'

// The messages the preview asked for, as a translator sees them: a <Trans>
// passes its message in the options, t`` in the descriptor.
function asked(spy: { mock: { calls: unknown[][] } }): string[] {
  return spy.mock.calls.map(([first, , options]) =>
    typeof first === 'object' && first !== null
      ? String((first as { message?: string }).message ?? '')
      : String((options as { message?: string } | undefined)?.message ?? '')
  )
}

let spy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  i18n.loadAndActivate({ locale: 'en', messages: {} })
  spy = vi.spyOn(i18n, '_')
})

afterEach(() => {
  spy.mockRestore()
})

function show(pricing: string) {
  return render(
    <I18nProvider i18n={i18n}>
      <FeePreview
        fees={{ platform: 5 } as never}
        price='20'
        currency='gbp'
        pricing={pricing}
      />
    </I18nProvider>
  )
}

// The payout's qualifier, "(minimum)" or "per period", sits inside its
// sentence, so a language can place and inflect it.
describe('The fee preview', () => {
  it.each([
    ['pwyw', 'estimated payout (minimum):'],
    ['subscription', 'estimated payout per period:'],
    ['fixed', 'estimated payout:'],
  ])('is one sentence for %s pricing', (pricing, payout) => {
    const { container } = show(pricing)
    expect(container.textContent).toBe(
      `Mochi fee (5%): £1.00 → ${payout} ~£19.00 before Stripe processing fees.`
    )
    const whole = asked(spy).filter(
      (message) =>
        message.includes('Mochi fee') &&
        message.includes(payout) &&
        message.includes('before Stripe processing fees.')
    )
    expect(whole).toHaveLength(1)
  })
})
