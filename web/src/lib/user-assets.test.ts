// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { describe, expect, it } from 'vitest'
import { userAsset } from './user-assets'

// The address after the app's own path.
const tail = (address: string | undefined) =>
  address === undefined ? undefined : address.split('/-/user/')[1]

describe('userAsset', () => {
  it("addresses an account's avatar and style", () => {
    const id = '1' + 'a'.repeat(49)
    expect(tail(userAsset(id, 'avatar'))).toBe(`${id}/asset/avatar`)
    expect(tail(userAsset(id, 'style'))).toBe(`${id}/asset/style`)
  })

  // An id is another server's value: one holding a slash stays one segment,
  // and one that cannot be a segment gets no address, so the avatar shows
  // initials rather than fetching some other address.
  it('keeps an id with a slash in its own segment', () => {
    expect(tail(userAsset('a/../b', 'avatar'))).toBe('a%2F..%2Fb/asset/avatar')
  })

  it('gives no address for an id that cannot be a segment', () => {
    for (const id of ['', '.', '..']) {
      expect(userAsset(id, 'avatar')).toBeUndefined()
    }
  })
})
