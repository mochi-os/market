// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nearestDuration, rememberRelist, takeRelist } from './relist'

const offered = ['1', '3', '5', '7', '10', '14']

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('relist settings', () => {
  it("carry the auction's reserve, buy-now price and anti-sniping setting", () => {
    rememberRelist(
      'l9',
      {
        reserve: 50000,
        instant: 90000,
        opens: 0,
        closes: 5 * 86400,
        extend: 0,
        extension: 10,
      },
      offered
    )
    expect(takeRelist('l9')).toEqual({
      reserve: 50000,
      instant: 90000,
      duration: '5',
      extend: 0,
      extension: 10,
    })
  })

  // Relisting needs a signed-in seller, inside the shell's sandboxed frame,
  // whose opaque origin refuses storage: the settings travel in memory.
  it('reach the editor where storage refuses every use', () => {
    const refused = () => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    }
    vi.stubGlobal('sessionStorage', {
      getItem: refused,
      setItem: refused,
      removeItem: refused,
    })
    vi.stubGlobal('localStorage', {
      getItem: refused,
      setItem: refused,
      removeItem: refused,
    })
    rememberRelist(
      'l10',
      {
        reserve: 2500,
        instant: 0,
        opens: 100,
        closes: 100 + 3 * 86400,
        extend: 300,
        extension: 120,
      },
      offered
    )
    expect(takeRelist('l10')).toEqual({
      reserve: 2500,
      instant: 0,
      duration: '3',
      extend: 300,
      extension: 120,
    })
  })

  it('hold nothing for a draft this page did not relist', () => {
    expect(takeRelist('l11')).toBeNull()
  })

  it('give a length the editor offers', () => {
    expect(nearestDuration(4 * 86400 - 60, offered)).toBe('3')
    expect(nearestDuration(6.6 * 86400, offered)).toBe('7')
    expect(nearestDuration(40 * 86400, offered)).toBe('14')
  })
})
