// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clockSkew } from '@/api/listings'
import { serverNow, useClosingReread } from './clock'

const NOW = 1_800_000_000

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW * 1000)
})

afterEach(() => {
  vi.useRealTimers()
})

describe("The server's clock", () => {
  // The server answered 100 in whole seconds, read before its answer arrived
  // at 99.8 here: it is at least 0.2 s ahead, and never taken to be further
  // ahead than it can be.
  it('is estimated no later than it can be', () => {
    expect(clockSkew(100, 99.8)).toBeCloseTo(0.2)
    vi.setSystemTime(NOW * 1000 + 900)
    expect(serverNow(0.2)).toBe(NOW + 1)
    vi.setSystemTime(NOW * 1000 + 700)
    expect(serverNow(0.2)).toBe(NOW)
  })

  it('is this one without a clock in the answer', () => {
    expect(clockSkew(undefined, 99.8)).toBe(0)
  })
})

describe('An auction the server still has open past its close', () => {
  it('is read again, waiting longer each time the answer has it open', () => {
    const reread = vi.fn()
    let answer = { status: 'active' }
    const { rerender } = renderHook(
      ({ closing, answer }) => useClosingReread(closing, answer, reread),
      { initialProps: { closing: true, answer } }
    )
    act(() => vi.advanceTimersByTime(999))
    expect(reread).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(reread).toHaveBeenCalledTimes(1)

    // The answer to that read still has it open.
    answer = { status: 'active' }
    rerender({ closing: true, answer })
    act(() => vi.advanceTimersByTime(1999))
    expect(reread).toHaveBeenCalledTimes(1)
    act(() => vi.advanceTimersByTime(1))
    expect(reread).toHaveBeenCalledTimes(2)
  })

  it('is not read again while no new answer has come', () => {
    const reread = vi.fn()
    const answer = { status: 'active' }
    renderHook(() => useClosingReread(true, answer, reread))
    act(() => vi.advanceTimersByTime(60000))
    expect(reread).toHaveBeenCalledTimes(1)
  })

  it('stops after the last wait', () => {
    const reread = vi.fn()
    const { rerender } = renderHook(
      ({ answer }) => useClosingReread(true, answer, reread),
      { initialProps: { answer: {} } }
    )
    for (let i = 0; i < 8; i++) {
      act(() => vi.advanceTimersByTime(20000))
      rerender({ answer: {} })
    }
    expect(reread).toHaveBeenCalledTimes(5)
  })

  it('is left alone once an answer has it closed', () => {
    const reread = vi.fn()
    const { rerender } = renderHook(
      ({ closing }) => useClosingReread(closing, {}, reread),
      { initialProps: { closing: true } }
    )
    rerender({ closing: false })
    act(() => vi.advanceTimersByTime(60000))
    expect(reread).not.toHaveBeenCalled()
  })
})
