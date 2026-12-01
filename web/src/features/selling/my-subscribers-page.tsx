// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { Link, useLoaderData } from '@tanstack/react-router'
import { APP_ROUTES } from '@/config/routes'
import type { Subscription } from '@/types'
import { Trans, useLingui } from '@lingui/react/macro'
import {
  EmptyState,
  GeneralError,
  ListSkeleton,
  LoadMore,
  Main,
  PageHeader,
  usePageTitle,
  useFormat,
} from '@mochi/web'
import { Users } from 'lucide-react'
import { subscriptionsApi } from '@/api/subscriptions'
import { useFormatPrice, formatFingerprint } from '@/lib/format'
import { useCursorList } from '@/lib/paging'
import { StatusBadge } from '@/components/shared/status-badge'

export function MySubscribersPage() {
  const { t } = useLingui()
  const { formatTimestamp } = useFormat()
  const formatPrice = useFormatPrice()
  usePageTitle(t`Subscribers`)
  const { data, error } = useLoaderData({
    from: '/_authenticated/subscribers',
  })

  const {
    items: subscriptions,
    total,
    hasMore,
    isLoading,
    loadMore,
  } = useCursorList<Subscription>({
    fetcher: (p) =>
      subscriptionsApi.subscribers(p).then((r) => ({
        items: r.subscriptions,
        total: r.total,
        next: r.next,
      })),
    initial: data
      ? {
          items: data.subscriptions as Subscription[],
          total: data.total,
          next: data.next,
        }
      : undefined,
    id: (subscription) => subscription.id,
    failure: t`Failed to load subscribers`,
  })

  return (
    <>
      <PageHeader
        icon={<Users className='size-4 md:size-5' />}
        title={t`Subscribers`}
      />
      <Main>
        {error && <GeneralError error={error} minimal mode='inline' />}
        {!data && isLoading ? (
          <ListSkeleton count={5} />
        ) : subscriptions.length === 0 ? (
          <EmptyState icon={Users} title={t`No subscribers`} />
        ) : (
          <>
            <div className='space-y-2'>
              {subscriptions.map((sub: Subscription) => (
                <div
                  key={sub.id}
                  className='flex items-center justify-between rounded-lg border p-4'
                >
                  <div className='min-w-0'>
                    <p className='truncate font-medium'>
                      <Link
                        to={APP_ROUTES.PROFILE(
                          sub.buyer,
                          sub.buyer_fingerprint
                        )}
                        className='hover:text-foreground underline'
                      >
                        {sub.buyer_name ||
                          formatFingerprint(sub.buyer_fingerprint)}
                      </Link>
                    </p>
                    <p className='text-muted-foreground text-xs'>
                      {sub.title} &middot; {formatTimestamp(sub.created)}
                    </p>
                    {sub.cancelled > 0 &&
                      (sub.status === 'active' || sub.status === 'paused') && (
                        <p className='text-xs text-amber-700 dark:text-amber-400'>
                          {sub.ends
                            ? t`Cancels on ${formatTimestamp(sub.ends)}`
                            : t`Cancels at the end of the current period`}
                        </p>
                      )}
                  </div>
                  <div className='flex items-center gap-3'>
                    <span className='text-sm'>
                      {sub.interval === 'yearly' ? (
                        <Trans>
                          {formatPrice(sub.amount, sub.currency)} per year
                        </Trans>
                      ) : (
                        <Trans>
                          {formatPrice(sub.amount, sub.currency)} per month
                        </Trans>
                      )}
                    </span>
                    <StatusBadge status={sub.status} subject='subscription' />
                  </div>
                </div>
              ))}
            </div>
            <LoadMore
              hasMore={hasMore}
              isLoading={isLoading}
              onLoadMore={loadMore}
              totalShown={subscriptions.length}
              total={total}
            />
          </>
        )}
      </Main>
    </>
  )
}
