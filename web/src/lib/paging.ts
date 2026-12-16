// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
//
// Cursor paging over the Comptroller's list events. Each answer carries `next`,
// the cursor of its last row, or "" when nothing follows; the next request
// sends it back as `after` and is answered the rows after that row, so a row
// added or moved ahead of it cannot shift the page onto rows already held.
// `page` is still sent, which a Comptroller that predates cursors pages by.
import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
} from 'react'
import { getErrorMessage, toast, useLoadMore } from '@mochi/web'

export interface CursorPage<T> {
  items: T[]
  total: number
  // Absent from a Comptroller that predates cursors.
  next?: string
}

export interface CursorRequest {
  page: number
  limit: number
  after?: string
}

// pagesRemain(held, total, next) -> boolean: Whether another page follows: ""
// ends the list; without a cursor, the rows held against the total.
export function pagesRemain(
  held: number,
  total: number,
  next: string | undefined
): boolean {
  return next === undefined ? held < total : next !== ''
}

// appendPage(held, rows, id) -> rows: The held rows with a page's rows after
// them, leaving out any row already held, so a list keyed by id never holds
// one twice.
export function appendPage<T>(
  held: T[],
  rows: T[],
  id: (row: T) => string
): T[] {
  const seen = new Set(held.map(id))
  const fresh: T[] = []
  for (const row of rows) {
    const key = id(row)
    if (seen.has(key)) continue
    seen.add(key)
    fresh.push(row)
  }
  return fresh.length === 0 ? held : [...held, ...fresh]
}

// nextCursor(sent, answered, added) -> cursor: What to ask the next page
// with: the answer's cursor, or the end once a page adds no row or hands back
// the cursor it was asked with, so a server that repeats itself cannot hold a
// list in a loop of requests.
export function nextCursor(
  sent: string | undefined,
  answered: string | undefined,
  added: number
): string | undefined {
  if (added === 0) return ''
  if (answered && answered === sent) return ''
  return answered
}

// pageRequest(page, limit, next) -> CursorRequest: What asks for the page after
// one that answered next.
export function pageRequest(
  page: number,
  limit: number,
  next: string | undefined
): CursorRequest {
  return next ? { page, limit, after: next } : { page, limit }
}

// everyPage(read, id, limit) -> rows: Every row of a list, page after page, until
// the answer says nothing follows. A cursor answered twice ends it too, so a
// Comptroller that repeats one cannot hold the caller in a loop.
export async function everyPage<T>(
  read: (request: CursorRequest) => Promise<CursorPage<T>>,
  id: (row: T) => string,
  limit = 100
): Promise<T[]> {
  let rows: T[] = []
  let page = 1
  let next: string | undefined
  const asked = new Set<string>()
  for (;;) {
    const request = pageRequest(page, limit, next)
    const answer = await read(request)
    const held = rows.length
    rows = appendPage(rows, answer.items, id)
    next = nextCursor(request.after, answer.next, rows.length - held)
    if (!pagesRemain(rows.length, answer.total, next)) return rows
    if (next !== undefined) {
      if (asked.has(next)) return rows
      asked.add(next)
    }
    page += 1
  }
}

export interface UseCursorListOptions<T, P> {
  fetcher: (params: P & CursorRequest) => Promise<CursorPage<T>>
  // The first page as the route's loader read it.
  initial?: CursorPage<T>
  params?: P
  limit?: number
  id: (row: T) => string
  // The toast for a page that cannot be read, when the server says nothing.
  failure: string
}

export interface UseCursorListResult<T> {
  items: T[]
  total: number
  hasMore: boolean
  isLoading: boolean
  // The last request failed: an automatic trigger must wait for the user.
  failed: boolean
  loadMore: () => Promise<void>
  reset: () => Promise<void>
  setItems: Dispatch<SetStateAction<T[]>>
  setTotal: Dispatch<SetStateAction<number>>
}

// useCursorList(options) -> a list paged by @mochi/web's useLoadMore, which
// holds the paging itself, with what market adds: a page that cannot be read
// is said in a toast, in the list's own words when the server says nothing,
// and marks the list failed.
export function useCursorList<T, P = Record<string, unknown>>(
  options: UseCursorListOptions<T, P>
): UseCursorListResult<T> {
  const { fetcher, failure, ...rest } = options
  const fetcherRef = useRef(fetcher)
  const failureRef = useRef(failure)
  useEffect(() => {
    fetcherRef.current = fetcher
    failureRef.current = failure
  })
  // The failure carries the list's own fallback, which useLoadMore's answer
  // keeps as the error, since what it would fall back on says only that the
  // load failed.
  const read = useCallback(async (params: P & CursorRequest) => {
    try {
      return await fetcherRef.current(params)
    } catch (err) {
      throw new Error(getErrorMessage(err, failureRef.current))
    }
  }, [])
  const list = useLoadMore<T, P>({ ...rest, fetcher: read })
  useEffect(() => {
    if (list.error) toast.error(list.error)
  }, [list.error])
  return {
    items: list.items,
    total: list.total,
    hasMore: list.hasMore,
    isLoading: list.isLoading,
    failed: list.error !== null,
    loadMore: list.loadMore,
    reset: list.reset,
    setItems: list.setItems,
    setTotal: list.setTotal,
  }
}
