// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { afterEach, expect, it, vi } from 'vitest'
import { assetsApi } from './assets'

const { saved } = vi.hoisted(() => ({ saved: vi.fn() }))

vi.mock('@mochi/web', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mochi/web')>()),
  shellSaveBlob: saved,
}))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// A body that takes this many seconds to arrive, and ends as the request does.
function slowly(seconds: number) {
  return async (_url: unknown, init?: RequestInit) => {
    let sent = 0
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const timer = setInterval(() => {
          controller.enqueue(new Uint8Array(10))
          if (++sent < seconds) return
          clearInterval(timer)
          controller.close()
        }, 1000)
        init?.signal?.addEventListener('abort', () => {
          clearInterval(timer)
          controller.error(new DOMException('aborted', 'AbortError'))
        })
      },
    })
    return new Response(body)
  }
}

// The client's own 30 seconds covered the whole body, so a buyer on a slow
// connection never got the file they had paid for.
it('saves a purchased file that takes longer than 30 seconds to arrive', async () => {
  vi.useFakeTimers()
  saved.mockResolvedValue(true)
  vi.stubGlobal('fetch', vi.fn(slowly(90)))
  const done = assetsApi.download('a1', 'manual.pdf')
  done.catch(() => {})
  await vi.advanceTimersByTimeAsync(95_000)
  await done
  const [blob, name] = saved.mock.calls[0] as [Blob, string]
  expect(name).toBe('manual.pdf')
  expect(blob.size).toBe(900)
})
