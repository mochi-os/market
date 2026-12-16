// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { useEffect, useRef } from 'react'

// serverNow(skew) -> seconds: The server's clock now, from this one and how
// far the server's was ahead of it when the page was read. skew may hold a
// fraction of a second.
export function serverNow(skew = 0): number {
  return Math.floor(Date.now() / 1000 + skew)
}

// How long a page waits before each re-read of an auction the server still
// answers open after this page's clock says it closed, in milliseconds. The
// server closes an auction by its own clock, which this page only estimates;
// after the last, the reader's Refresh is left.
export const CLOSING_REREADS = [1000, 2000, 4000, 8000, 16000]

// useClosingReread(closing, answer, reread): While closing - the server's
// last answer has the auction open though its close has passed on this page's
// clock - call reread after each of CLOSING_REREADS in turn, the next once the
// answer it asked for (a new answer object) still has it open. An answer that
// has it closed, or open with a later close, ends the waits and resets them.
export function useClosingReread(
  closing: boolean,
  answer: unknown,
  reread: () => void
) {
  const tries = useRef(0)
  const rereadRef = useRef(reread)
  useEffect(() => {
    rereadRef.current = reread
  })
  useEffect(() => {
    if (!closing) {
      tries.current = 0
      return
    }
    const delay = CLOSING_REREADS[tries.current]
    if (delay === undefined) return
    const id = setTimeout(() => {
      tries.current += 1
      rereadRef.current()
    }, delay)
    return () => clearTimeout(id)
  }, [closing, answer])
}
