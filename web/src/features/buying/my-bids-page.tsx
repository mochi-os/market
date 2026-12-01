// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { Link, useLoaderData } from '@tanstack/react-router'
import { APP_ROUTES } from '@/config/routes'
import { Route } from '@/routes/_authenticated/bids'
import type { Bid } from '@/types'
import { Trans, useLingui } from '@lingui/react/macro'
import {
  Button,
  EmptyState,
  GeneralError,
  ListSkeleton,
  LoadMore,
  Main,
  PageHeader,
  usePageTitle,
  useFormat,
} from '@mochi/web'
import { CreditCard, Gavel } from 'lucide-react'
import { bidsApi } from '@/api/auctions'
import { useFormatPrice } from '@/lib/format'
import { useCursorList } from '@/lib/paging'
import { StatusBadge } from '@/components/shared/status-badge'

export function MyBidsPage() {
  const { t } = useLingui()
  const { formatTimestamp } = useFormat()
  const formatPrice = useFormatPrice()
  usePageTitle(t`Bids`)
  const { data, error } = useLoaderData({ from: '/_authenticated/bids' })
  const { status } = Route.useSearch()
  const navigate = Route.useNavigate()

  const FILTERS = [
    { id: undefined, label: t`All` },
    { id: 'active' as const, label: t`Active` },
    { id: 'outbid' as const, label: t`Outbid` },
    { id: 'won' as const, label: t`Won` },
    { id: 'lost' as const, label: t`Lost` },
  ]

  const {
    items: bids,
    total,
    hasMore,
    isLoading,
    loadMore,
  } = useCursorList<Bid, { status?: string }>({
    fetcher: (p) =>
      bidsApi
        .mine(p)
        .then((r) => ({ items: r.bids, total: r.total, next: r.next })),
    initial: data
      ? { items: data.bids as Bid[], total: data.total, next: data.next }
      : undefined,
    params: { status },
    id: (bid) => bid.id,
    failure: t`Failed to load bids`,
  })

  return (
    <>
      <PageHeader
        icon={<Gavel className='size-4 md:size-5' />}
        title={t`Bids`}
      />
      <Main>
        <div className='mb-4 flex gap-1 border-b'>
          {FILTERS.map((f) => {
            const active = status === f.id
            return (
              <button
                key={f.label}
                onClick={() =>
                  void navigate({
                    search: f.id ? { status: f.id } : {},
                    replace: true,
                  })
                }
                className={`border-b-2 px-3 py-2 text-sm transition-colors ${
                  active
                    ? 'border-primary font-medium'
                    : 'text-muted-foreground hover:text-foreground border-transparent'
                }`}
              >
                {f.label}
              </button>
            )
          })}
        </div>
        {error && <GeneralError error={error} minimal mode='inline' />}
        {!data && isLoading ? (
          <ListSkeleton count={5} />
        ) : bids.length === 0 ? (
          <EmptyState icon={Gavel} title={t`No bids`} />
        ) : (
          <>
            <div className='space-y-2'>
              {bids.map((bid: Bid) => (
                <div
                  key={bid.id}
                  className='flex items-center justify-between rounded-lg border p-4'
                >
                  <div className='min-w-0'>
                    <p className='truncate font-medium'>
                      {bid.title || t`Untitled listing`}
                    </p>
                    <p className='text-muted-foreground text-xs'>
                      <Trans>Your bid:</Trans>{' '}
                      {formatPrice(bid.amount, bid.currency ?? 'gbp')}
                      {bid.current_bid
                        ? ' \u00b7 ' +
                          t`Current: ${formatPrice(bid.current_bid, bid.currency ?? 'gbp')}`
                        : ''}
                    </p>
                    <p className='text-muted-foreground text-xs'>
                      {formatTimestamp(bid.created)}
                    </p>
                  </div>
                  <div className='flex items-center gap-2'>
                    {bid.status === 'won' && bid.listing && (
                      <Link to={APP_ROUTES.CHECKOUT(bid.listing)}>
                        <Button size='sm'>
                          <CreditCard className='size-4' />
                          <Trans>Complete purchase</Trans>
                        </Button>
                      </Link>
                    )}
                    {/* Cancelling an auction marks its bids lost; they were not. */}
                    <StatusBadge
                      status={
                        bid.auction_status === 'cancelled'
                          ? 'cancelled'
                          : bid.status
                      }
                      subject='auction'
                    />
                  </div>
                </div>
              ))}
            </div>
            <LoadMore
              hasMore={hasMore}
              isLoading={isLoading}
              onLoadMore={loadMore}
              totalShown={bids.length}
              total={total}
            />
          </>
        )}
      </Main>
    </>
  )
}
