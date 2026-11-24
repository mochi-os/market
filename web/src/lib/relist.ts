// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
//
// A relisted auction's settings, handed from the page that relisted it to the
// editor of the new draft: the Comptroller answers them with the relist and
// does not keep them on the draft. Both pages are in this one app, so the
// settings are held in memory, as the Android client's repository holds them.
// Storage was used once and lost them all: relisting needs a signed-in seller,
// who is inside the shell's sandboxed frame, whose opaque origin refuses
// sessionStorage, so every relisted auction lost its reserve.

export interface RelistAuction {
  reserve: number
  instant: number
  opens: number
  closes: number
  extend: number
  extension: number
}

// What the editor takes: the duration as one of the lengths it offers.
export interface RelistSettings {
  reserve: number
  instant: number
  duration: string
  // Absent when held by a page that predates them.
  extend?: number
  extension?: number
}

// The settings of each draft relisted while this page has been open, by the
// draft's id. Kept after the editor reads them, so a render repeated in
// development, or the editor opened again, reads the same.
const held = new Map<string, RelistSettings>()

// nearestDuration(seconds, offered) -> string: The offered length in days
// nearest to the auction's, so the editor's picker shows one of its own.
export function nearestDuration(seconds: number, offered: string[]): string {
  const days = seconds / 86400
  let best = offered[0] ?? '7'
  for (const value of offered) {
    if (Math.abs(Number(value) - days) < Math.abs(Number(best) - days)) {
      best = value
    }
  }
  return best
}

// rememberRelist(listing, auction, offered): Hold the relisted auction's
// settings for the new draft's editor.
export function rememberRelist(
  listing: string,
  auction: RelistAuction,
  offered: string[]
): void {
  held.set(listing, {
    reserve: Number(auction.reserve) || 0,
    instant: Number(auction.instant) || 0,
    duration: nearestDuration(auction.closes - auction.opens, offered),
    extend: auction.extend === undefined ? undefined : Number(auction.extend),
    extension:
      auction.extension === undefined ? undefined : Number(auction.extension),
  })
}

// takeRelist(listing) -> settings or null: The settings held for a draft, or
// null for one this page did not relist.
export function takeRelist(listing: string): RelistSettings | null {
  return held.get(listing) ?? null
}
