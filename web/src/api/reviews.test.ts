// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ordersApi } from './orders'
import { reviewsApi } from './reviews'

const post = vi.hoisted(() => vi.fn())
vi.mock('./client', () => ({ client: { post } }))

const review = (id: string, visible: number) => ({
  id,
  rating: 4,
  text: 'Fine',
  response: '',
  visible,
  status: 'published',
})

beforeEach(() => {
  post.mockReset()
})

// The Comptroller sends visible as 0 or 1, and React renders a numeric 0 where
// a page writes `review.visible && ...`: every review inside its blind window
// showed stray zeros.
describe('a review as it arrives', () => {
  it.each([
    ['inbox', () => reviewsApi.inbox()],
    ['sent', () => reviewsApi.sent()],
    ['account', () => reviewsApi.account({ id: 'a1' })],
  ])('carries visible as a boolean in %s', async (_name, call) => {
    post.mockResolvedValueOnce({
      data: { reviews: [review('r1', 0), review('r2', 1)], total: 2 },
    })
    const { reviews } = await call()
    expect(reviews.map((r) => r.visible)).toEqual([false, true])
  })

  it('carries visible as a boolean on an order', async () => {
    post.mockResolvedValueOnce({
      data: {
        order: { id: 'o1' },
        review: review('r1', 0),
        peer_review: review('r2', 1),
        dispute: null,
        assets: [],
        can_review: false,
      },
    })
    const { review: mine, peer_review: peer } = await ordersApi.get('o1')
    expect(mine?.visible).toBe(false)
    expect(peer?.visible).toBe(true)
  })

  it('leaves an order without reviews without them', async () => {
    post.mockResolvedValueOnce({
      data: { order: { id: 'o1' }, review: null, peer_review: null },
    })
    const { review: mine, peer_review: peer } = await ordersApi.get('o1')
    expect(mine).toBeNull()
    expect(peer).toBeNull()
  })
})
