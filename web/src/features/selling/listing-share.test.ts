// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
//
// A listing in words, as a share of it says it.
import { describe, expect, it } from 'vitest'
import type { Listing } from '@/types'
import { listingWords } from './listing-share'

// The app's price as useFormatPrice writes it, for a test to read.
const price = (amount: number, currency: string) =>
  `${currency.toUpperCase()} ${amount / 100}`

const teapot: Pick<Listing, 'title' | 'price' | 'currency'> = {
  title: 'Teapot',
  price: 1250,
  currency: 'gbp',
}

describe('listingWords', () => {
  it('is the title, then the price after a blank line', () => {
    // THE POINT: a feed's post is Markdown, which joins lines a single
    // newline parts, so the price is a paragraph of its own.
    expect(listingWords(teapot, price)).toBe('Teapot\n\nGBP 12.5')
  })

  it('leaves out a price the listing has none of', () => {
    expect(listingWords({ ...teapot, price: 0 }, price)).toBe('Teapot')
    expect(
      listingWords({ ...teapot, currency: '' as Listing['currency'] }, price)
    ).toBe('Teapot')
  })

  it("leaves the description to the listing's page", () => {
    const described = { ...teapot, description: 'Holds four cups.' }
    expect(listingWords(described, price)).toBe('Teapot\n\nGBP 12.5')
  })
})
