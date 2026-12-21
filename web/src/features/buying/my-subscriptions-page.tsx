// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { useState } from 'react'
import {
  Link,
  useLoaderData,
  useNavigate,
  useRouter,
} from '@tanstack/react-router'
import { APP_ROUTES } from '@/config/routes'
import type { Subscription } from '@/types'
import { Trans, useLingui } from '@lingui/react/macro'
import {
  Button,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  GeneralError,
  ListSkeleton,
  LoadMore,
  Main,
  PageHeader,
  toast,
  toastAction,
  getAppPath,
  getErrorMessage,
  shellNavigateTop,
  usePageTitle,
  useFormat,
} from '@mochi/web'
import {
  CreditCard,
  MoreHorizontal,
  Package,
  Pause,
  Play,
  Store,
  X,
} from 'lucide-react'
import { subscriptionsApi } from '@/api/subscriptions'
import { useFormatPrice } from '@/lib/format'
import { useCursorList } from '@/lib/paging'
import { StatusBadge } from '@/components/shared/status-badge'
import { useCheckoutReturn } from './use-checkout-return'

// subscriptionActions(sub) -> flags: What the Comptroller takes for a
// subscription, so the menu offers no action it can only refuse. A past-due
// subscription can always be ended now (Stripe goes on retrying its unpaid
// renewal), even once it is scheduled to end; its card can be changed only
// while it is not, and its listing still for sale. Reactivating needs the
// listing still for sale too; an older Comptroller that does not say how the
// listing stands leaves that to its refusal.
export function subscriptionActions(sub: Subscription) {
  const forSale = !sub.listing_status || sub.listing_status === 'active'
  const live = sub.status === 'active' || sub.status === 'paused'
  const update = sub.status === 'past_due' && sub.cancelled === 0 && forSale
  const pause = sub.status === 'active' && sub.cancelled === 0
  const resume = sub.status === 'paused' && sub.cancelled === 0
  const resubscribe = sub.status === 'cancelled'
  const cancel = sub.status === 'past_due' || (live && sub.cancelled === 0)
  const reactivate = live && sub.cancelled > 0 && forSale
  return {
    update,
    pause,
    resume,
    resubscribe,
    cancel,
    reactivate,
    any: update || pause || resume || resubscribe || cancel || reactivate,
  }
}

export function MySubscriptionsPage() {
  const { t } = useLingui()
  const { formatTimestamp } = useFormat()
  const formatPrice = useFormatPrice()
  usePageTitle(t`Subscriptions`)
  const navigate = useNavigate()
  const router = useRouter()
  const { data, error } = useLoaderData({
    from: '/_authenticated/subscriptions',
  })
  const [cancelId, setCancelId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  // Stripe's success_url lands here with the Checkout session.
  useCheckoutReturn(t`Subscription started`)

  const {
    items: subscriptions,
    total,
    hasMore,
    isLoading,
    loadMore,
  } = useCursorList<Subscription>({
    fetcher: (p) =>
      subscriptionsApi.mine(p).then((r) => ({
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
    failure: t`Failed to load subscriptions`,
  })

  async function handlePause(id: string) {
    try {
      await toastAction(subscriptionsApi.pause(id), {
        loading: t`Pausing...`,
        success: t`Subscription paused`,
        error: (e) => getErrorMessage(e, t`Failed to pause`),
      })
      await router.invalidate()
    } catch {
      // toastAction already showed error
    }
  }

  async function handleResume(id: string) {
    try {
      await toastAction(subscriptionsApi.resume(id), {
        loading: t`Resuming...`,
        success: t`Subscription resumed`,
        error: (e) => getErrorMessage(e, t`Failed to resume`),
      })
      await router.invalidate()
    } catch {
      // toastAction already showed error
    }
  }

  async function handleReactivate(id: string) {
    try {
      await toastAction(subscriptionsApi.reactivate(id), {
        loading: t`Reactivating...`,
        success: t`Subscription reactivated`,
        error: (e) => getErrorMessage(e, t`Failed to reactivate`),
      })
      await router.invalidate()
    } catch {
      // toastAction already showed error
    }
  }

  // A renewal that failed leaves the subscription past due: Stripe's billing
  // portal, on the seller's connected account, takes a new card. Only the
  // server-vetted same-origin redirect is followed, as at checkout.
  async function handleUpdatePayment(id: string) {
    try {
      const result = await subscriptionsApi.portal({
        id,
        return: `${window.location.origin + getAppPath()}/subscriptions`,
      })
      if (result.redirect) {
        shellNavigateTop(result.redirect)
      } else {
        toast.error(t`Failed to open payment settings`)
      }
    } catch (err) {
      toast.error(getErrorMessage(err, t`Failed to open payment settings`))
    }
  }

  async function handleCancel() {
    if (cancelId == null) return
    setLoading(true)
    try {
      await toastAction(subscriptionsApi.cancel(cancelId), {
        loading: t`Cancelling subscription...`,
        success: t`Subscription cancelled`,
        error: (e) => getErrorMessage(e, t`Failed to cancel`),
      })
      setCancelId(null)
      await router.invalidate()
    } catch {
      // toastAction already showed error
    } finally {
      setLoading(false)
    }
  }

  // Name the item and the concrete access-end date in the cancel confirmation
  // so the buyer knows what they keep and until when, rather than the abstract
  // "end of your current billing period".
  // A past-due subscription is cancelled at once, not at the period's end:
  // its renewal was never paid.
  const cancelSub = subscriptions.find((s) => s.id === cancelId)
  const cancelTitle = cancelSub?.title || t`Untitled listing`
  const cancelDesc =
    cancelSub?.status === 'past_due'
      ? t`This will cancel ${cancelTitle} now. Its renewal payment failed, so access ends straight away.`
      : cancelSub && cancelSub.ends > 0
        ? t`This will cancel ${cancelTitle}. You will keep access until ${formatTimestamp(cancelSub.ends)}, after which it will not renew.`
        : t`This will cancel your subscription. You will lose access at the end of your current billing period.`

  return (
    <>
      <PageHeader
        icon={<Package className='size-4 md:size-5' />}
        title={t`Subscriptions`}
      />
      <Main>
        {error && <GeneralError error={error} minimal mode='inline' />}
        {!data && isLoading ? (
          <ListSkeleton count={5} />
        ) : subscriptions.length === 0 ? (
          <EmptyState
            icon={Package}
            title={t`No subscriptions`}
            description={t`Subscriptions are recurring purchases — sellers list them with monthly or yearly pricing.`}
          >
            <Link to='/' search={{ pricing: 'subscription' }}>
              <Button>
                <Store className='size-4' />
                <Trans>Browse subscriptions</Trans>
              </Button>
            </Link>
          </EmptyState>
        ) : (
          <>
            <div className='space-y-2'>
              {subscriptions.map((sub: Subscription) => (
                <div
                  key={sub.id}
                  className='flex items-center justify-between rounded-lg border p-4'
                >
                  <div className='min-w-0'>
                    <Link
                      to={APP_ROUTES.LISTINGS.VIEW(sub.listing)}
                      className='block truncate font-medium hover:underline'
                    >
                      {sub.title || t`Untitled listing`}
                    </Link>
                    <p className='text-muted-foreground text-xs'>
                      {sub.interval === 'yearly' ? (
                        <Trans>
                          {formatPrice(sub.amount, sub.currency)} per year
                        </Trans>
                      ) : (
                        <Trans>
                          {formatPrice(sub.amount, sub.currency)} per month
                        </Trans>
                      )}{' '}
                      &middot; {formatTimestamp(sub.created)}
                    </p>
                    {sub.cancelled > 0 &&
                      (sub.status === 'active' || sub.status === 'paused') && (
                        <p className='text-xs text-amber-700 dark:text-amber-400'>
                          {sub.ends
                            ? t`Cancels on ${formatTimestamp(sub.ends)}`
                            : t`Cancels at the end of the current period`}
                        </p>
                      )}
                    {sub.cancelled === 0 &&
                      sub.status === 'active' &&
                      sub.ends > 0 && (
                        <p className='text-muted-foreground text-xs'>
                          {t`Renews on ${formatTimestamp(sub.ends)}`}
                        </p>
                      )}
                  </div>
                  <div className='flex items-center gap-2'>
                    <StatusBadge status={sub.status} subject='subscription' />
                    {subscriptionActions(sub).any && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant='ghost'
                            size='icon'
                            className='size-8'
                            aria-label={t`Open subscription actions`}
                          >
                            <MoreHorizontal className='size-4' />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align='end'>
                          {subscriptionActions(sub).update && (
                            <DropdownMenuItem
                              onClick={() => handleUpdatePayment(sub.id)}
                            >
                              <CreditCard className='me-2 size-4' />{' '}
                              <Trans>Update payment method</Trans>
                            </DropdownMenuItem>
                          )}
                          {subscriptionActions(sub).pause && (
                            <DropdownMenuItem
                              onClick={() => handlePause(sub.id)}
                            >
                              <Pause className='me-2 size-4' />{' '}
                              <Trans>Pause</Trans>
                            </DropdownMenuItem>
                          )}
                          {subscriptionActions(sub).resume && (
                            <DropdownMenuItem
                              onClick={() => handleResume(sub.id)}
                            >
                              <Play className='me-2 size-4' />{' '}
                              <Trans>Resume</Trans>
                            </DropdownMenuItem>
                          )}
                          {subscriptionActions(sub).resubscribe && (
                            <DropdownMenuItem
                              onClick={() =>
                                navigate({
                                  to: APP_ROUTES.CHECKOUT(sub.listing),
                                })
                              }
                            >
                              <Play className='me-2 size-4' />{' '}
                              <Trans>Re-subscribe</Trans>
                            </DropdownMenuItem>
                          )}
                          {subscriptionActions(sub).cancel && (
                            <DropdownMenuItem
                              onClick={() => setCancelId(sub.id)}
                            >
                              <X className='me-2 size-4' />{' '}
                              <Trans context='withdraw'>Cancel</Trans>
                            </DropdownMenuItem>
                          )}
                          {subscriptionActions(sub).reactivate && (
                            <DropdownMenuItem
                              onClick={() => handleReactivate(sub.id)}
                            >
                              <Play className='me-2 size-4' />{' '}
                              <Trans>Reactivate</Trans>
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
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

        <ConfirmDialog
          open={cancelId != null}
          onOpenChange={(open) => !open && setCancelId(null)}
          title={t`Cancel subscription`}
          desc={cancelDesc}
          handleConfirm={handleCancel}
          confirmText={t`Cancel subscription`}
          icon={<X className='size-4' />}
          destructive
          isLoading={loading}
        />
      </Main>
    </>
  )
}
