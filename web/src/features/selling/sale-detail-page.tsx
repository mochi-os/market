// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { useEffect, useState } from 'react'
import {
  Link,
  useLoaderData,
  useNavigate,
  useRouter,
  useSearch,
} from '@tanstack/react-router'
import {
  useDeliveryMethods,
  useDisputeReasons,
  useStripeChargebackReasons,
} from '@/config/constants'
import { APP_ROUTES } from '@/config/routes'
import type { Fees, Order } from '@/types'
import { Plural, Trans, useLingui } from '@lingui/react/macro'
import {
  Button,
  Card,
  CardContent,
  ConfirmDialog,
  EmptyState,
  GeneralError,
  Input,
  Label,
  Main,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  toast,
  getErrorMessage,
  usePageTitle,
  useFormat,
} from '@mochi/web'
import {
  MessageCircle,
  Package,
  Receipt,
  Reply,
  Send,
  Star,
  Truck,
} from 'lucide-react'
import { accountsApi } from '@/api/accounts'
import { disputesApi } from '@/api/disputes'
import { ordersApi } from '@/api/orders'
import { reviewsApi } from '@/api/reviews'
import {
  useFormatPrice,
  formatFingerprint,
  currencyDecimals,
  fromMinorUnits,
} from '@/lib/format'
import { refundable, refundAmount } from '@/lib/refund'
import { useRegionName } from '@/lib/shipping'
import { AuditTimeline } from '@/components/shared/audit-timeline'
import { StatusBadge } from '@/components/shared/status-badge'
import { MessageSheet } from '@/features/listing/message-sheet'

export function SaleDetailPage() {
  const { t } = useLingui()
  const DELIVERY_METHODS = useDeliveryMethods()
  const { formatTimestamp } = useFormat()
  const formatPrice = useFormatPrice()
  const DISPUTE_REASONS = useDisputeReasons()
  const STRIPE_CHARGEBACK_REASONS = useStripeChargebackReasons()
  usePageTitle(t`Sale`)
  const { data, error } = useLoaderData({
    from: '/_authenticated/sales_/$orderId',
  })
  const navigate = useNavigate()
  const router = useRouter()
  const search = useSearch({ strict: false }) as { thread?: string }
  const [carrier, setCarrier] = useState('')
  const [tracking, setTracking] = useState('')
  const [trackingUrl, setTrackingUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [respondOpen, setRespondOpen] = useState(false)
  const [respondBody, setRespondBody] = useState('')
  const [fees, setFees] = useState<Fees | null>(null)
  useEffect(() => {
    accountsApi
      .fees()
      .then(setFees)
      .catch(() => {})
  }, [])
  const [refundOpen, setRefundOpen] = useState(false)
  const [refundText, setRefundText] = useState('')
  // The order as the last change answered it, while the loader's copy is the
  // one it changed.
  const [shipped, setShipped] = useState<{
    source: typeof data
    order: Order
  } | null>(null)
  const regionName = useRegionName()
  const [reviewRating, setReviewRating] = useState('5')
  const [reviewText, setReviewText] = useState('')
  const [messageOpen, setMessageOpen] = useState(!!search.thread)

  if (error) {
    return (
      <>
        <PageHeader
          icon={<Package className='size-4 md:size-5' />}
          title={t`Sale`}
        />
        <Main>
          <GeneralError error={error} minimal mode='inline' />
        </Main>
      </>
    )
  }

  if (!data) {
    return (
      <>
        <PageHeader
          icon={<Package className='size-4 md:size-5' />}
          title={t`Sale`}
        />
        <Main>
          <EmptyState icon={Package} title={t`Order not found`} />
        </Main>
      </>
    )
  }

  const {
    listing,
    dispute,
    review,
    peer_review: peerReview,
    can_review: canReview,
  } = data
  const order = shipped?.source === data ? shipped.order : data.order
  const remaining = order.total - (order.refunded ?? 0)
  const refund = refundAmount(refundText, remaining, order.currency)

  async function handleRespond() {
    setLoading(true)
    try {
      await disputesApi.respond({ id: dispute!.id, body: respondBody })
      toast.success(t`Response submitted`)
      setRespondOpen(false)
      await router.invalidate()
    } catch (err) {
      toast.error(getErrorMessage(err, t`Failed to submit response`))
    } finally {
      setLoading(false)
    }
  }

  async function handleReview() {
    setLoading(true)
    try {
      await reviewsApi.create({
        order: order.id,
        rating: Number(reviewRating),
        text: reviewText,
      })
      toast.success(t`Review submitted`)
      setReviewText('')
      await router.invalidate()
    } catch (err) {
      toast.error(getErrorMessage(err, t`Failed to submit review`))
    } finally {
      setLoading(false)
    }
  }

  async function handleRefund() {
    // A full refund sends no amount.
    if (!refund) return
    setLoading(true)
    try {
      await ordersApi.refund({ id: order.id, ...refund })
      toast.success(
        refund.amount === undefined
          ? t`Refund issued`
          : t`Partial refund issued`
      )
      setRefundOpen(false)
      setRefundText('')
      // Not the answer alone: a refund can also close the order to a review.
      await router.invalidate()
    } catch (err) {
      toast.error(getErrorMessage(err, t`Failed to issue refund`))
    } finally {
      setLoading(false)
    }
  }

  async function handleShip() {
    setLoading(true)
    try {
      // The answer is the order as orders/get reads it, names and all.
      const answer = await ordersApi.ship({
        id: order.id,
        carrier,
        tracking,
        url: trackingUrl,
      })
      setShipped({ source: data, order: answer })
      toast.success(t`Marked as shipped`)
    } catch (err) {
      toast.error(getErrorMessage(err, t`Failed to mark as shipped`))
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <PageHeader
        icon={<Package className='size-4 md:size-5' />}
        title={listing?.title || t`Untitled listing`}
        back={{
          label: t`Sales`,
          onFallback: () => navigate({ to: APP_ROUTES.SALES }),
        }}
      />
      <Main>
        <div className='max-w-2xl space-y-4'>
          <Card className='rounded-lg'>
            <CardContent className='space-y-3 p-4'>
              <div className='flex items-center justify-between'>
                <span className='text-muted-foreground text-sm'>
                  <Trans>Status</Trans>
                </span>
                <StatusBadge status={order.status} />
              </div>
              <div className='flex items-center justify-between'>
                <span className='text-muted-foreground text-sm'>
                  <Trans>Buyer</Trans>
                </span>
                <Link
                  to={APP_ROUTES.PROFILE(order.buyer, order.buyer_fingerprint)}
                  className='hover:text-foreground text-sm underline'
                >
                  {order.buyer_name ||
                    formatFingerprint(order.buyer_fingerprint)}
                </Link>
              </div>
              <div className='flex items-center justify-between'>
                <span className='text-muted-foreground text-sm'>
                  <Trans>Total</Trans>
                </span>
                <span className='font-medium'>
                  {formatPrice(order.total, order.currency)}
                </span>
              </div>
              <div className='flex items-center justify-between'>
                <span className='text-muted-foreground text-sm'>
                  <Trans>Your payout</Trans>
                </span>
                <span className='font-medium'>
                  {formatPrice(order.payout, order.currency)}
                </span>
              </div>
              {order.refunded > 0 && (
                <div className='flex items-center justify-between'>
                  <span className='text-muted-foreground text-sm'>
                    <Trans>Refunded</Trans>
                  </span>
                  <span className='font-medium'>
                    {formatPrice(order.refunded, order.currency)}
                    {order.refunded < order.total && (
                      <span className='text-muted-foreground'>
                        {' '}
                        <Trans>
                          of {formatPrice(order.total, order.currency)}
                        </Trans>
                      </span>
                    )}
                  </span>
                </div>
              )}
              <div className='flex items-center justify-between'>
                <span className='text-muted-foreground text-sm'>
                  <Trans>Delivery</Trans>
                </span>
                <span className='text-sm'>
                  {DELIVERY_METHODS.find((d) => d.value === order.delivery)
                    ?.label ?? order.delivery}
                </span>
              </div>
              {order.carrier && (
                <div className='flex items-center justify-between'>
                  <span className='text-muted-foreground text-sm'>
                    <Trans>Tracking</Trans>
                  </span>
                  <span className='text-sm'>
                    {order.carrier}
                    {order.tracking &&
                      (order.url ? (
                        <>
                          :{' '}
                          <a
                            href={order.url}
                            target='_blank'
                            rel='noopener noreferrer'
                            className='underline'
                          >
                            {order.tracking}
                          </a>
                        </>
                      ) : (
                        `: ${order.tracking}`
                      ))}
                  </span>
                </div>
              )}
              <div className='flex items-center justify-between'>
                <span className='text-muted-foreground text-sm'>
                  <Trans>Purchased</Trans>
                </span>
                <span className='text-sm'>
                  {formatTimestamp(order.created)}
                </span>
              </div>
            </CardContent>
          </Card>

          {listing && (
            <div className='flex flex-wrap gap-2'>
              <Button variant='outline' onClick={() => setMessageOpen(true)}>
                <MessageCircle className='me-1 size-4' />
                <Trans>Message buyer</Trans>
              </Button>
            </div>
          )}

          {dispute &&
            (() => {
              const isChargeback = dispute.opener === 'stripe'
              const label =
                STRIPE_CHARGEBACK_REASONS[dispute.reason] ?? t`Other reason`
              const reasonLabel = isChargeback
                ? t`Chargeback: ${label}`
                : (DISPUTE_REASONS.find((r) => r.value === dispute.reason)
                    ?.label ?? t`Other reason`)
              return (
                <Card className='rounded-lg'>
                  <CardContent className='space-y-3 p-4'>
                    <div className='flex items-center justify-between'>
                      <h3 className='font-medium'>
                        {isChargeback ? reasonLabel : t`Refund request`}
                      </h3>
                      <StatusBadge status={dispute.status} />
                    </div>
                    {!isChargeback && (
                      <div className='flex items-center justify-between'>
                        <span className='text-muted-foreground text-sm'>
                          <Trans>Reason</Trans>
                        </span>
                        <span className='text-sm'>{reasonLabel}</span>
                      </div>
                    )}
                    {!isChargeback &&
                      dispute.status === 'resolved_buyer' &&
                      dispute.refund_amount > 0 && (
                        <div className='flex items-center justify-between'>
                          <span className='text-muted-foreground text-sm'>
                            {dispute.refund_amount < order.total
                              ? t`Refunded (partial)`
                              : t`Refunded`}
                          </span>
                          <span className='text-sm'>
                            {formatPrice(dispute.refund_amount, order.currency)}
                            {dispute.refund_amount < order.total && (
                              <span className='text-muted-foreground'>
                                {' '}
                                <Trans>
                                  of {formatPrice(order.total, order.currency)}
                                </Trans>
                              </span>
                            )}
                          </span>
                        </div>
                      )}
                    {isChargeback && dispute.fee > 0 && (
                      <div className='flex items-center justify-between'>
                        <span className='text-muted-foreground text-sm'>
                          <Trans>Chargeback fee</Trans>
                        </span>
                        <span className='text-sm'>
                          {formatPrice(dispute.fee, order.currency)}
                          {dispute.fee_refunded >= dispute.fee &&
                            dispute.fee_refunded > 0 && (
                              <span className='text-muted-foreground'>
                                {' '}
                                <Trans>(refunded)</Trans>
                              </span>
                            )}
                          {dispute.fee_refunded > 0 &&
                            dispute.fee_refunded < dispute.fee && (
                              <span className='text-muted-foreground'>
                                {' '}
                                <Trans>
                                  (
                                  {formatPrice(
                                    dispute.fee_refunded,
                                    order.currency
                                  )}{' '}
                                  refunded)
                                </Trans>
                              </span>
                            )}
                          {dispute.status === 'resolved_buyer' &&
                            dispute.fee_refunded === 0 && (
                              <span className='text-muted-foreground'>
                                {' '}
                                <Trans>(kept by Stripe)</Trans>
                              </span>
                            )}
                        </span>
                      </div>
                    )}
                    {isChargeback &&
                      dispute.status === 'open' &&
                      dispute.evidence_due > 0 && (
                        <div className='flex items-center justify-between'>
                          <span className='text-muted-foreground text-sm'>
                            <Trans>Evidence due by</Trans>
                          </span>
                          <span className='text-sm'>
                            {formatTimestamp(dispute.evidence_due)}
                          </span>
                        </div>
                      )}
                    {isChargeback && (
                      <p className='text-muted-foreground text-sm'>
                        <Trans>
                          Submit evidence on Stripe Dashboard. Stripe debited
                          the disputed amount and any chargeback fee from your
                          Connect balance until resolution.
                        </Trans>
                      </p>
                    )}
                    {!isChargeback && dispute.description && (
                      <div>
                        <div className='text-muted-foreground text-sm'>
                          <Trans>Buyer's details</Trans>
                        </div>
                        <div className='text-sm whitespace-pre-wrap'>
                          {dispute.description}
                        </div>
                      </div>
                    )}
                    {!isChargeback && dispute.response && (
                      <div>
                        <div className='text-muted-foreground text-sm'>
                          <Trans>Your response</Trans>
                        </div>
                        <div className='text-sm whitespace-pre-wrap'>
                          {dispute.response}
                        </div>
                      </div>
                    )}
                    {dispute.resolution && (
                      <div>
                        <div className='text-muted-foreground text-sm'>
                          {isChargeback ? t`Outcome` : t`Staff resolution`}
                        </div>
                        <div className='text-sm whitespace-pre-wrap'>
                          {dispute.resolution}
                        </div>
                      </div>
                    )}
                    {dispute.decider === 'buyer' && (
                      <p className='text-muted-foreground text-sm'>
                        <Trans>Withdrawn by the buyer</Trans>
                      </p>
                    )}
                    {!isChargeback && dispute.status === 'open' && (
                      <Button onClick={() => setRespondOpen(true)}>
                        <Reply className='size-4' />
                        <Trans>Respond</Trans>
                      </Button>
                    )}
                  </CardContent>
                </Card>
              )
            })()}

          {(() => {
            if (!refundable(order, dispute)) return null
            return (
              <Card className='rounded-lg'>
                <CardContent className='space-y-3 p-4'>
                  <h3 className='font-medium'>
                    <Trans>Issue refund</Trans>
                  </h3>
                  <p className='text-muted-foreground text-sm'>
                    {fees ? (
                      <Trans>
                        Refund {formatPrice(remaining, order.currency)} or a
                        smaller amount to the buyer. Mochi's {fees.platform}%
                        fee is returned proportionally.
                      </Trans>
                    ) : (
                      <Trans>
                        Refund {formatPrice(remaining, order.currency)} or a
                        smaller amount to the buyer. Mochi's fee is returned
                        proportionally.
                      </Trans>
                    )}
                    {dispute &&
                      dispute.status === 'open' &&
                      dispute.opener !== 'stripe' &&
                      ' ' + t`This will resolve the open dispute.`}
                  </p>
                  <Button
                    onClick={() => setRefundOpen(true)}
                    disabled={loading}
                  >
                    <Receipt className='size-4' />
                    <Trans>Issue refund</Trans>
                  </Button>
                </CardContent>
              </Card>
            )
          })()}

          {order.status === 'paid' && order.delivery === 'shipping' && (
            <Card className='rounded-lg'>
              <CardContent className='space-y-3 p-4'>
                <h3 className='font-medium'>
                  <Trans>Ship order</Trans>
                </h3>
                <div>
                  <Label htmlFor='carrier'>
                    <Trans>Carrier</Trans>
                  </Label>
                  <Input
                    id='carrier'
                    value={carrier}
                    onChange={(e) => setCarrier(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor='tracking'>
                    <Trans>Tracking number</Trans>
                  </Label>
                  <Input
                    id='tracking'
                    value={tracking}
                    onChange={(e) => setTracking(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor='trackingUrl'>
                    <Trans>Tracking URL</Trans>
                  </Label>
                  <Input
                    id='trackingUrl'
                    value={trackingUrl}
                    onChange={(e) => setTrackingUrl(e.target.value)}
                  />
                </div>
                <Button
                  onClick={handleShip}
                  loading={loading}
                  icon={<Truck className='me-1 size-4' />}
                >
                  {t`Mark as shipped`}
                </Button>
              </CardContent>
            </Card>
          )}

          {order.delivery === 'shipping' && order.address_name && (
            <Card className='rounded-lg'>
              <CardContent className='space-y-1 p-4'>
                <h3 className='font-medium'>
                  <Trans>Shipping address</Trans>
                </h3>
                <p className='text-sm'>{order.address_name}</p>
                <p className='text-sm'>{order.address_line1}</p>
                {order.address_line2 && (
                  <p className='text-sm'>{order.address_line2}</p>
                )}
                <p className='text-sm'>
                  {order.address_city}
                  {order.address_region && `, ${order.address_region}`}
                </p>
                <p className='text-sm'>{order.address_postcode}</p>
                <p className='text-sm'>{regionName(order.address_country)}</p>
              </CardContent>
            </Card>
          )}

          {order.status === 'completed' && review && (
            <Card className='rounded-lg'>
              <CardContent className='space-y-3 p-4'>
                <div className='flex items-center justify-between'>
                  <h3 className='font-medium'>
                    <Trans>Your review of the buyer</Trans>
                  </h3>
                  <div className='flex'>
                    {Array.from({ length: 5 }, (_, i) => (
                      <Star
                        key={i}
                        className={`size-4 ${
                          i < review.rating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-muted-foreground/30'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                {review.text && (
                  <p className='text-sm whitespace-pre-wrap'>{review.text}</p>
                )}
                {review.status === 'published' && !review.visible && (
                  <p className='text-muted-foreground text-xs italic'>
                    <Trans>
                      Hidden until the buyer reviews you, or after 14 days.
                    </Trans>
                  </p>
                )}
                {review.status === 'hidden' && (
                  <p className='text-xs text-amber-700 italic dark:text-amber-400'>
                    <Trans>This review was hidden by Mochi staff.</Trans>
                  </p>
                )}
                {review.status === 'removed' && (
                  <p className='text-xs text-amber-700 italic dark:text-amber-400'>
                    <Trans>This review was removed by Mochi staff.</Trans>
                  </p>
                )}
                {review.response && (
                  <div className='space-y-1 border-s-2 ps-3'>
                    <div className='text-muted-foreground text-xs'>
                      <Trans>Buyer's response</Trans>
                    </div>
                    <p className='text-sm whitespace-pre-wrap'>
                      {review.response}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {order.status === 'completed' && peerReview && (
            <Card className='rounded-lg'>
              <CardContent className='space-y-3 p-4'>
                <div className='flex items-center justify-between'>
                  <h3 className='font-medium'>
                    <Trans>
                      Review from{' '}
                      <Link
                        to={APP_ROUTES.PROFILE(
                          order.buyer,
                          order.buyer_fingerprint
                        )}
                        className='hover:text-foreground underline'
                      >
                        {peerReview.reviewer_name ||
                          formatFingerprint(peerReview.reviewer_fingerprint)}
                      </Link>
                    </Trans>
                  </h3>
                  <div className='flex'>
                    {Array.from({ length: 5 }, (_, i) => (
                      <Star
                        key={i}
                        className={`size-4 ${
                          i < peerReview.rating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-muted-foreground/30'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                {peerReview.text && (
                  <p className='text-sm whitespace-pre-wrap'>
                    {peerReview.text}
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          {canReview && (
            <Card className='rounded-lg'>
              <CardContent className='space-y-3 p-4'>
                <h3 className='font-medium'>
                  <Trans>Leave a review of the buyer</Trans>
                </h3>
                <div>
                  <Label>
                    <Trans>Rating</Trans>
                  </Label>
                  <Select value={reviewRating} onValueChange={setReviewRating}>
                    <SelectTrigger className='w-24'>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          <Plural value={n} one='# star' other='# stars' />
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor='reviewText'>
                    <Trans>Review</Trans>
                  </Label>
                  <Textarea
                    id='reviewText'
                    value={reviewText}
                    onChange={(e) => setReviewText(e.target.value)}
                    rows={3}
                  />
                </div>
                <Button
                  onClick={handleReview}
                  loading={loading}
                  icon={<Star className='me-1 size-4' />}
                >
                  <Trans>Submit review</Trans>
                </Button>
              </CardContent>
            </Card>
          )}

          <AuditTimeline kind='order' object={order.id} />
        </div>

        <ConfirmDialog
          open={respondOpen}
          onOpenChange={setRespondOpen}
          title={t`Respond to refund request`}
          desc=''
          handleConfirm={handleRespond}
          confirmText={t`Submit response`}
          icon={<Send className='size-4' />}
          isLoading={loading}
          disabled={!respondBody.trim()}
        >
          <div>
            <Label htmlFor='respondBody'>
              <Trans>Your response</Trans>
            </Label>
            <Textarea
              id='respondBody'
              value={respondBody}
              onChange={(e) => setRespondBody(e.target.value)}
              rows={4}
            />
          </div>
        </ConfirmDialog>

        <ConfirmDialog
          open={refundOpen}
          onOpenChange={(open) => {
            setRefundOpen(open)
            if (!open) setRefundText('')
          }}
          title={t`Issue refund`}
          desc=''
          handleConfirm={handleRefund}
          confirmText={t`Issue refund`}
          icon={<Receipt className='size-4' />}
          isLoading={loading}
          disabled={refund === null}
        >
          <div>
            <Label htmlFor='refundAmount'>
              <Trans>Amount ({order.currency.toUpperCase()})</Trans>
            </Label>
            <Input
              id='refundAmount'
              // Text, as the other money fields are: a number input hands
              // script '' for text it cannot read ("12,50" on an English
              // page), which reads as blank and so as a full refund. As text
              // every character reaches refundAmount, which refuses it.
              inputMode={
                currencyDecimals(order.currency) === 0 ? 'numeric' : 'decimal'
              }
              placeholder={
                // i18n-format-ok: the amount as the field takes it,
                // dot-decimal as refundAmount reads it whatever the locale;
                // locale-aware formatNumber would emit a hint it refuses.
                fromMinorUnits(remaining, order.currency).toFixed(
                  currencyDecimals(order.currency)
                )
              }
              value={refundText}
              aria-invalid={refund === null}
              aria-describedby={
                refund === null ? 'refundAmount-error' : undefined
              }
              onChange={(e) => setRefundText(e.target.value)}
            />
            {refund === null && (
              <p
                id='refundAmount-error'
                className='text-destructive mt-1 text-xs'
                role='alert'
              >
                {t`Enter an amount between ${formatPrice(1, order.currency)} and ${formatPrice(remaining, order.currency)}`}
              </p>
            )}
            <p className='text-muted-foreground mt-1 text-xs'>
              <Trans>
                Leave blank to refund the full remaining{' '}
                {formatPrice(remaining, order.currency)}.
              </Trans>
            </p>
          </div>
        </ConfirmDialog>
      </Main>
      {listing && (
        <MessageSheet
          listingId={listing.id}
          listingTitle={listing.title}
          threadId={search.thread}
          buyer={order.buyer}
          open={messageOpen}
          onOpenChange={setMessageOpen}
        />
      )}
    </>
  )
}
