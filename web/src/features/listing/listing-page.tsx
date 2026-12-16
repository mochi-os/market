// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { useEffect, useRef, useState } from 'react'
import {
  Link,
  useLoaderData,
  useNavigate,
  useParams,
  useRouter,
  useSearch,
} from '@tanstack/react-router'
import {
  useAuctionDurations,
  useReasonText,
  useReportReasons,
} from '@/config/constants'
import { APP_ROUTES } from '@/config/routes'
import type { Asset, Auction, Bid, Listing, Photo, Review } from '@/types'
import { Plural, Trans, useLingui } from '@lingui/react/macro'
import {
  Badge,
  Button,
  Card,
  CardContent,
  ConfirmDialog,
  EmptyState,
  EntityAvatar,
  GeneralError,
  Input,
  Label,
  Main,
  PageHeader,
  Skeleton,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  ShareMenu,
  Textarea,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  toast,
  toastAction,
  getErrorMessage,
  usePageTitle,
  useFormat,
  useAuthStore,
  getAppPath,
  shellNavigateTop,
  AssetImage,
} from '@mochi/web'
import {
  BadgeCheck,
  Bell,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  ExternalLink,
  Pencil,
  Eye,
  Flag,
  Gavel,
  LoaderCircle,
  LogIn,
  MessageCircle,
  Package,
  RefreshCw,
  RotateCw,
  Send,
  Share2,
  Truck,
  MapPin,
  ShoppingCart,
  X,
} from 'lucide-react'
import { assetsApi } from '@/api/assets'
import { bidsApi } from '@/api/auctions'
import { listingsApi } from '@/api/listings'
import { reservationsApi } from '@/api/orders'
import { photosApi } from '@/api/photos'
import { reportsApi } from '@/api/reports'
import { reviewsApi } from '@/api/reviews'
import { useAccountStore } from '@/stores/account-store'
import { serverNow, useClosingReread } from '@/lib/clock'
import {
  useFormatPrice,
  locationName,
  toMinorUnits,
  currencyDecimals,
  safeJsonParse,
} from '@/lib/format'
import {
  galleryAddresses,
  getThumbnailUrl,
  type PhotoRoute,
} from '@/lib/photos'
import { addRecentlyViewed } from '@/lib/recently-viewed'
import { rememberRelist } from '@/lib/relist'
import { isReported, markReported } from '@/lib/reported'
import { useShareLabels } from '@/lib/share-labels'
import { byRegionName, useRegionName } from '@/lib/shipping'
import { AuditTimeline } from '@/components/shared/audit-timeline'
import { ConditionBadge } from '@/components/shared/condition-badge'
import { Countdown } from '@/components/shared/countdown'
import { PriceDisplay } from '@/components/shared/price-display'
import { RatingStars } from '@/components/shared/rating-stars'
import { SavedButton } from '@/components/shared/saved-button'
import { StatusBadge } from '@/components/shared/status-badge'
import { shareable, useListingShare } from '@/features/selling/listing-share'
import type { ListingLoaderData } from './load-listing'
import { MessageSheet } from './message-sheet'

export function ListingPage() {
  const { t } = useLingui()
  const AUCTION_DURATIONS = useAuctionDurations()
  const { formatTimestamp, formatFileSize } = useFormat()
  const formatPrice = useFormatPrice()
  const REPORT_REASONS = useReportReasons()
  const {
    data,
    photos: loadedPhotos,
    error,
  } = useLoaderData({ strict: false }) as ListingLoaderData
  const navigate = useNavigate()
  const router = useRouter()
  const { account } = useAccountStore()
  const isLoggedIn = useAuthStore((s) => s.isAuthenticated)
  const shareListing = useListingShare()
  const shareLabels = useShareLabels()
  const params = useParams({ strict: false }) as { threadId?: string }
  const search = useSearch({ strict: false }) as {
    messages?: boolean
    thread?: string
  }
  const [photos, setPhotos] = useState<Photo[]>([])
  const [photosLoaded, setPhotosLoaded] = useState(false)
  const [selectedPhoto, setSelectedPhoto] = useState(0)
  const [mainPhotoLoading, setMainPhotoLoading] = useState(false)

  const goToPhoto = (i: number) => {
    if (i === selectedPhoto || i < 0 || i >= photos.length) return
    setMainPhotoLoading(true)
    setSelectedPhoto(i)
  }
  const prevPhoto = () =>
    goToPhoto((selectedPhoto - 1 + photos.length) % photos.length)
  const nextPhoto = () => goToPhoto((selectedPhoto + 1) % photos.length)

  const listing = data?.listing
  // The seller sees their own listing's photos through the owned routes,
  // which answer whatever the listing's state: the public ones refuse a
  // listing that is held, rejected, removed or whose seller is suspended, and
  // only the Comptroller knows which of those applies.
  const photoRoute: PhotoRoute =
    isLoggedIn && !!listing && account?.id === listing.seller
      ? 'owned'
      : 'public'
  const gallery = galleryAddresses(photos, selectedPhoto, photoRoute)
  usePageTitle(listing?.title || t`Listing`)
  const regionName = useRegionName()
  const shipping = byRegionName(data?.shipping ?? [], regionName)
  const assets = data?.assets ?? []
  // The Comptroller's own judgement of file access: a live subscription paid
  // through a date still to come.
  const entitled = data?.my_subscription?.entitled === true
  const [downloading, setDownloading] = useState<Set<string>>(new Set())
  const seller = data?.seller
  const auction = data?.auction
  const routeThreadId = params.threadId ? params.threadId : search.thread
  const [messageOpen, setMessageOpen] = useState(
    !!routeThreadId || search.messages === true
  )
  const [relisting, setRelisting] = useState(false)
  const [cancellingCheckout, setCancellingCheckout] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportReason, setReportReason] = useState('prohibited')
  const [reportDetails, setReportDetails] = useState('')
  const [reporting, setReporting] = useState(false)
  const [alreadyReported, setAlreadyReported] = useState(false)

  const savedRef = useRef<string | null>(null)
  useEffect(() => {
    if (listing && listing.id !== savedRef.current) {
      savedRef.current = listing.id
      void addRecentlyViewed(listing)
      void isReported(listing.id).then(setAlreadyReported)
    }
  }, [listing])

  // The detail listing has no server-enriched `photo` (only search results do),
  // so the home page's "Recently viewed" cards would render imageless. Once this
  // listing's photos have loaded, re-store it with the first photo so the
  // thumbnail shows (works anonymously — the photo route is public).
  useEffect(() => {
    if (listing && photosLoaded && photos.length > 0) {
      void addRecentlyViewed({ ...listing, photo: photos[0] })
    }
  }, [listing, photosLoaded, photos])

  useEffect(() => {
    if (photos.length < 2) return
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null
      if (
        t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.isContentEditable)
      )
        return
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setMainPhotoLoading(true)
        setSelectedPhoto((s) => (s - 1 + photos.length) % photos.length)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        setMainPhotoLoading(true)
        setSelectedPhoto((s) => (s + 1) % photos.length)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [photos.length])

  // The loader asked for the photos beside the listing; a listing reached by
  // another id, or a loader that predates it, asks here. The seller's own
  // listing is asked for through the owned list.
  useEffect(() => {
    if (!listing) return
    let current = true
    setPhotosLoaded(false)
    const list =
      photoRoute === 'owned'
        ? photosApi.ownedList(listing.id).catch(() => null)
        : loadedPhotos?.listing === listing.id
          ? loadedPhotos.list
          : photosApi.list(listing.id).catch(() => null)
    void list.then((answer) => {
      if (!current) return
      if (answer) setPhotos(answer)
      setPhotosLoaded(true)
    })
    return () => {
      current = false
    }
  }, [listing, loadedPhotos, photoRoute])

  // The seller's reviews need the listing's answer, so they are asked for once
  // it is here rather than holding the whole page back. Supplementary: a
  // failure leaves the section out.
  const sellerId = seller?.id
  const [reviews, setReviews] = useState<{
    reviews: Review[]
    total: number
  } | null>(null)
  useEffect(() => {
    setReviews(null)
    if (!sellerId) return
    let current = true
    reviewsApi
      .account({ id: sellerId, role: 'buyer', limit: 5 })
      .then((answer) => {
        if (current) setReviews(answer)
      })
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [sellerId])

  if (error) {
    return (
      <>
        <PageHeader
          icon={<Package className='size-4 md:size-5' />}
          title={t`Listing`}
        />
        <Main>
          <GeneralError error={error} minimal mode='inline' />
        </Main>
      </>
    )
  }

  if (!listing) {
    return (
      <>
        <PageHeader
          icon={<Package className='size-4 md:size-5' />}
          title={t`Listing`}
        />
        <Main>
          <EmptyState icon={Package} title={t`Listing not found`} />
        </Main>
      </>
    )
  }

  // Gate on isLoggedIn too: accounts/get requires a token, so an anonymous
  // refresh would 401 and leave the account store in an error state rather
  // than answering anything about this listing's owner.
  const isOwner = isLoggedIn && account?.id === listing.seller
  const tags = safeJsonParse<string[]>(listing.tags, [])

  function handleMessageSeller() {
    setMessageOpen(true)
  }

  async function handleDownload(asset: Asset) {
    setDownloading((prev) => new Set(prev).add(asset.id))
    try {
      await assetsApi.download(asset.id, asset.filename, asset.hosting)
    } catch (err) {
      toast.error(getErrorMessage(err, t`Failed to download`))
    } finally {
      setDownloading((prev) => {
        const next = new Set(prev)
        next.delete(asset.id)
        return next
      })
    }
  }

  async function handleReport() {
    if (!listing) return
    setReporting(true)
    try {
      await reportsApi.create({
        target: String(listing.id),
        type: 'listing',
        reason: reportReason,
        details: reportDetails,
      })
      void markReported(listing.id)
      setAlreadyReported(true)
      toast.success(t`Report submitted`)
      setReportOpen(false)
      setReportDetails('')
      setReportReason('prohibited')
    } catch (err) {
      toast.error(getErrorMessage(err, t`Failed to submit report`))
    } finally {
      setReporting(false)
    }
  }

  async function handleRelist() {
    if (!listing) return
    setRelisting(true)
    try {
      const result = await toastAction(listingsApi.relist(listing.id), {
        loading: t`Relisting...`,
        success: t`Listing copied as draft`,
        error: (e) => getErrorMessage(e, t`Failed to relist`),
      })
      if (result.auction) {
        rememberRelist(
          result.listing.id,
          result.auction,
          AUCTION_DURATIONS.map((d) => d.value)
        )
      }
      navigate({ to: APP_ROUTES.LISTINGS.EDIT(result.listing.id) })
    } catch {
      // toastAction already showed error
    } finally {
      setRelisting(false)
    }
  }

  async function handleCancelCheckout() {
    if (!listing) return
    setCancellingCheckout(true)
    try {
      await reservationsApi.cancel(listing.id)
      toast.success(t`Checkout cancelled`)
      await router.invalidate()
    } catch (err) {
      toast.error(getErrorMessage(err, t`Failed to cancel checkout`))
    } finally {
      setCancellingCheckout(false)
    }
  }

  return (
    <>
      <PageHeader
        icon={<Package className='size-4 md:size-5' />}
        title={listing.title}
        back={{ label: t`Back`, onFallback: () => navigate({ to: '/' }) }}
        actions={
          isOwner && listing.status === 'draft' ? (
            <Link to={APP_ROUTES.LISTINGS.EDIT(listing.id)}>
              <Button variant='outline' size='sm'>
                <Pencil className='size-4' />
                <Trans>Edit</Trans>
              </Button>
            </Link>
          ) : isOwner &&
            (listing.status === 'expired' || listing.status === 'sold') ? (
            <Button
              variant='outline'
              size='sm'
              onClick={handleRelist}
              loading={relisting}
              icon={<RotateCw className='size-4' />}
            >
              {t`Relist`}
            </Button>
          ) : isLoggedIn && shareable(listing) ? (
            // Anyone signed in may share a live listing; an anonymous visitor
            // has no feed or chat to share it to.
            <ShareMenu share={() => shareListing(listing)} labels={shareLabels}>
              <Button variant='outline' size='sm'>
                <Share2 className='size-4' />
                <Trans>Share</Trans>
              </Button>
            </ShareMenu>
          ) : undefined
        }
      />
      <Main>
        <div className='grid grid-cols-1 gap-6 lg:grid-cols-3 lg:gap-8'>
          <div className='min-w-0 space-y-8 lg:col-span-2'>
            {/* Photo gallery */}
            {!photosLoaded ? (
              <div className='space-y-2'>
                <Skeleton className='h-[min(60vw,26rem)] w-full rounded-lg lg:h-[26rem]' />
                <div className='flex gap-2'>
                  <Skeleton className='size-14 rounded-lg sm:size-16' />
                  <Skeleton className='size-14 rounded-lg sm:size-16' />
                  <Skeleton className='size-14 rounded-lg sm:size-16' />
                </div>
              </div>
            ) : gallery ? (
              <div className='space-y-2'>
                <div className='group bg-muted relative h-[min(60vw,26rem)] overflow-hidden rounded-lg lg:h-[26rem]'>
                  {/* Low-res thumbnail underlay shown instantly while full res loads */}
                  <AssetImage
                    key={`thumb-${gallery.underlay}`}
                    src={gallery.underlay}
                    alt=''
                    aria-hidden
                    className='absolute inset-0 size-full scale-105 object-contain blur-md'
                  />
                  <AssetImage
                    key={`full-${gallery.main}`}
                    src={gallery.main}
                    alt={listing.title}
                    onLoad={() => setMainPhotoLoading(false)}
                    onError={() => setMainPhotoLoading(false)}
                    className={`relative size-full object-contain transition-opacity duration-200 ease-out ${
                      mainPhotoLoading ? 'opacity-0' : 'opacity-100'
                    }`}
                  />
                  {mainPhotoLoading && (
                    <div className='pointer-events-none absolute inset-0 flex items-center justify-center'>
                      <span className='bg-background/80 inline-flex size-10 items-center justify-center rounded-full shadow-md backdrop-blur-sm'>
                        <LoaderCircle className='text-primary size-5 animate-spin' />
                      </span>
                    </div>
                  )}

                  {photos.length > 1 && (
                    <>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type='button'
                            aria-label={t`Previous photo`}
                            onClick={prevPhoto}
                            className='bg-background/85 text-foreground hover:bg-background focus-visible:ring-ring/40 absolute top-1/2 left-2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-full shadow-md backdrop-blur-sm transition-all duration-150 ease-out hover:scale-105 focus-visible:ring-2 focus-visible:outline-none active:scale-95 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100'
                          >
                            <ChevronLeft className='size-5' />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent>{t`Previous photo`}</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type='button'
                            aria-label={t`Next photo`}
                            onClick={nextPhoto}
                            className='bg-background/85 text-foreground hover:bg-background focus-visible:ring-ring/40 absolute top-1/2 right-2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-full shadow-md backdrop-blur-sm transition-all duration-150 ease-out hover:scale-105 focus-visible:ring-2 focus-visible:outline-none active:scale-95 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100'
                          >
                            <ChevronRight className='size-5' />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent>{t`Next photo`}</TooltipContent>
                      </Tooltip>
                      <div className='bg-background/85 absolute right-2 bottom-2 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums shadow-sm backdrop-blur-sm'>
                        {selectedPhoto + 1} / {photos.length}
                      </div>
                    </>
                  )}
                </div>
                {photos.length > 1 && (
                  <div className='flex gap-2 overflow-x-auto pb-1'>
                    {photos.map((photo, i) => (
                      <button
                        key={photo.id}
                        type='button'
                        aria-label={t`View photo ${i + 1}`}
                        onClick={() => goToPhoto(i)}
                        className={`size-14 shrink-0 overflow-hidden rounded-lg border-2 transition-colors sm:size-16 ${
                          i === selectedPhoto
                            ? 'border-primary'
                            : 'hover:border-border-strong border-transparent opacity-70 hover:opacity-100'
                        }`}
                      >
                        <AssetImage
                          src={getThumbnailUrl(photo, photoRoute)}
                          alt=''
                          className='size-full object-cover'
                        />
                      </button>
                    ))}
                  </div>
                )}
                {/* The neighbours' previews, through the main image's own
                    path so that the fetch is shared and switching shows them
                    at once */}
                {gallery.ahead.length > 0 && (
                  <div className='hidden'>
                    {gallery.ahead.map((address) => (
                      <AssetImage key={address} src={address} alt='' />
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className='from-surface-2 to-muted flex h-[min(60vw,26rem)] w-full flex-col items-center justify-center gap-3 rounded-lg bg-gradient-to-br lg:h-[26rem]'>
                <span className='bg-background/60 ring-border inline-flex size-16 items-center justify-center rounded-full ring-1'>
                  {listing.type === 'digital' ? (
                    <Download className='text-muted-foreground/70 size-8' />
                  ) : (
                    <Package className='text-muted-foreground/70 size-8' />
                  )}
                </span>
                <span className='text-muted-foreground/70 text-xs font-medium tracking-wider uppercase'>
                  {listing.type === 'digital' ? (
                    <Trans>Digital item — no preview</Trans>
                  ) : (
                    <Trans>No image</Trans>
                  )}
                </span>
              </div>
            )}

            {/* Details */}
            <div className='space-y-5'>
              <div className='flex flex-wrap items-center gap-2'>
                {listing.condition && (
                  <ConditionBadge condition={listing.condition} />
                )}
                <StatusBadge
                  status={
                    listing.moderation === 'hold'
                      ? 'hold'
                      : listing.moderation === 'rejected'
                        ? 'rejected'
                        : listing.status
                  }
                />
                {!!listing.shipping && (
                  <Badge variant='outline'>
                    <Truck className='me-1 size-3' /> <Trans>Shipping</Trans>
                  </Badge>
                )}
                {!!listing.pickup && (
                  <Badge variant='outline'>
                    <MapPin className='me-1 size-3' /> <Trans>Pickup</Trans>
                  </Badge>
                )}
                {listing.type !== 'physical' && (
                  <Badge variant='outline'>
                    <Download className='me-1 size-3' /> <Trans>Digital</Trans>
                  </Badge>
                )}
              </div>

              {listing.description && (
                <div className='prose prose-sm dark:prose-invert prose-p:my-3 prose-p:leading-relaxed prose-ul:my-3 prose-ul:list-disc prose-ul:ps-6 prose-ol:my-3 prose-ol:list-decimal prose-ol:ps-6 prose-li:my-1 max-w-none whitespace-pre-wrap'>
                  {listing.description}
                </div>
              )}

              {tags.length > 0 && (
                <div className='flex flex-wrap gap-1'>
                  {tags.map((tag) => (
                    <Badge key={tag} variant='secondary'>
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}

              {listing.information && (
                <div>
                  <h3 className='mb-1 text-sm font-medium'>
                    <Trans>Delivery information</Trans>
                  </h3>
                  <p className='text-muted-foreground text-sm whitespace-pre-wrap'>
                    {listing.information}
                  </p>
                </div>
              )}
            </div>

            {/* Shipping options */}
            {shipping.length > 0 && (
              <div>
                <h3 className='mb-3 text-sm font-semibold'>
                  <Trans>Shipping options</Trans>
                </h3>
                <div className='space-y-2'>
                  {shipping.map((opt) => (
                    <div
                      key={opt.id}
                      className='flex items-center justify-between rounded-lg border p-3.5 text-sm'
                    >
                      <span>{regionName(opt.region)}</span>
                      <div className='flex items-center gap-3'>
                        {opt.days && (
                          <span className='text-muted-foreground'>
                            <Trans>{opt.days} days</Trans>
                          </span>
                        )}
                        <span className='font-medium'>
                          {formatPrice(
                            opt.price,
                            opt.currency || listing.currency
                          )}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Assets: a subscriber whose subscription gives access now
                downloads them here, as a buyer does from the order */}
            {assets.length > 0 && (
              <div>
                <h3 className='mb-3 text-sm font-semibold'>
                  <Trans>Digital assets</Trans>
                </h3>
                <div className='space-y-1'>
                  {assets.map((asset) => (
                    <div
                      key={asset.id}
                      className='flex items-center justify-between gap-2 text-sm'
                    >
                      <span className='min-w-0 truncate'>{asset.filename}</span>
                      <span className='flex shrink-0 items-center gap-2'>
                        <span className='text-muted-foreground'>
                          {formatFileSize(asset.size)}
                        </span>
                        {entitled && (
                          <Button
                            variant='outline'
                            size='sm'
                            loading={downloading.has(asset.id)}
                            icon={
                              asset.hosting === 'external' ? (
                                <ExternalLink className='size-4' />
                              ) : (
                                <Download className='size-4' />
                              )
                            }
                            onClick={() => void handleDownload(asset)}
                          >
                            <Trans>Download</Trans>
                          </Button>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Seller reviews */}
            {reviews && reviews.reviews.length > 0 && seller && (
              <div>
                <div className='mb-3 flex items-center justify-between'>
                  <h3 className='text-sm font-semibold'>
                    <Trans>Seller reviews</Trans>
                  </h3>
                  {reviews.total > reviews.reviews.length && (
                    <Link
                      to={APP_ROUTES.PROFILE(seller.id, seller.fingerprint)}
                      className='text-muted-foreground hover:text-foreground text-xs hover:underline'
                    >
                      <Trans>See all {reviews.total}</Trans>
                    </Link>
                  )}
                </div>
                <div className='space-y-3'>
                  {reviews.reviews.map((review: Review) => (
                    <Card key={review.id} className='rounded-lg'>
                      <CardContent className='space-y-2 p-4'>
                        <div className='flex min-w-0 items-center gap-2'>
                          <RatingStars rating={review.rating} whole />
                          <span className='text-muted-foreground text-xs'>
                            {formatTimestamp(review.created)}
                          </span>
                          {review.listing && review.listing_title && (
                            <>
                              <span className='text-muted-foreground text-xs'>
                                ·
                              </span>
                              <Link
                                to={APP_ROUTES.LISTINGS.VIEW(review.listing)}
                                className='text-muted-foreground hover:text-foreground min-w-0 truncate text-xs hover:underline'
                              >
                                {review.listing_title}
                              </Link>
                            </>
                          )}
                        </div>
                        {review.text && (
                          <p className='text-sm'>{review.text}</p>
                        )}
                        {review.response && (
                          <div className='ms-4 border-s-2 ps-3'>
                            <p className='text-xs font-medium'>
                              <Trans>Seller response</Trans>
                            </p>
                            <p className='text-muted-foreground text-sm'>
                              {review.response}
                            </p>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Sidebar */}
          <div className='min-w-0 space-y-4 lg:sticky lg:top-[calc(var(--sticky-top,0px)+4rem)] lg:max-h-[calc(100vh-var(--sticky-top,0px)-5rem)] lg:self-start lg:overflow-y-auto lg:pr-1'>
            {isOwner &&
              (listing.moderation === 'rejected' ||
                listing.moderation === 'hold') && (
                <RejectionCard
                  listing={listing}
                  appealPending={data?.appeal_pending ?? false}
                />
              )}
            {isOwner && listing.moderation === 'manual' && listing.notes && (
              <ApprovalCard listing={listing} />
            )}
            {isOwner && data?.warnings && data.warnings.length > 0 && (
              <WarningCard warnings={data.warnings} />
            )}
            <Card className='rounded-lg'>
              <CardContent className='space-y-5 p-5'>
                <div className='space-y-2'>
                  <h2 className='text-lg leading-snug font-semibold'>
                    {listing.title}
                  </h2>
                  <div className='text-2xl font-bold tabular-nums'>
                    <PriceDisplay listing={listing} />
                  </div>
                </div>

                <div className='space-y-1.5'>
                  {listing.location && (
                    <p className='text-muted-foreground text-sm'>
                      <MapPin className='me-1 inline size-3' />
                      {locationName(listing.location)}
                    </p>
                  )}
                  {listing.quantity > 0 && (
                    <p className='text-muted-foreground text-sm'>
                      <Plural
                        value={listing.quantity}
                        one='# available'
                        other='# available'
                      />
                    </p>
                  )}
                  {listing.created > 0 && (
                    <p className='text-muted-foreground text-xs'>
                      <Trans>Listed {formatTimestamp(listing.created)}</Trans>
                    </p>
                  )}
                </div>

                {/* Auction panel */}
                {auction && (
                  <AuctionPanel
                    auction={auction}
                    listing={listing}
                    isOwner={isOwner}
                    myOrder={data?.my_order ?? null}
                    bids={data?.bids ?? []}
                    sellerActive={
                      seller?.status === 'active' || !seller?.status
                    }
                    skew={data?.skew ?? 0}
                  />
                )}

                {/* Seller is not currently transacting */}
                {!isOwner &&
                  listing.status === 'active' &&
                  seller?.status &&
                  seller.status !== 'active' && (
                    <p className='text-muted-foreground text-sm'>
                      <Trans>
                        This seller is not currently accepting new orders.
                      </Trans>
                    </p>
                  )}

                {/* Buy actions. The reserving buyer's view stays buyable even after
                    inventory hits 0 and the listing flips to 'sold' — their own
                    drop_reservations on retry releases inventory and opens a fresh
                    Stripe Checkout. */}
                {!isOwner &&
                  listing.status === 'active' &&
                  !isLoggedIn &&
                  listing.pricing !== 'auction' && (
                    <Button
                      className='w-full'
                      onClick={() => shellNavigateTop('/')}
                    >
                      <LogIn className='me-1 size-4' />
                      {listing.pricing === 'subscription' ? (
                        <Trans>Log in to subscribe</Trans>
                      ) : (
                        <Trans>Log in to buy</Trans>
                      )}
                    </Button>
                  )}
                {!isOwner &&
                  (listing.status === 'active' || !!data?.my_reservation) &&
                  isLoggedIn && (
                    <div className='space-y-3'>
                      {data?.my_reservation && (
                        <p className='text-muted-foreground text-sm'>
                          <Trans>
                            You have a checkout in progress for this listing.
                          </Trans>
                        </p>
                      )}
                      <div className='flex flex-col gap-2'>
                        {(!seller?.status || seller.status === 'active') &&
                          listing.pricing !== 'auction' &&
                          listing.pricing !== 'subscription' && (
                            <Link
                              to={APP_ROUTES.CHECKOUT(listing.id)}
                              className='block'
                            >
                              <Button className='w-full'>
                                <ShoppingCart className='me-1 size-4' />
                                {data?.my_reservation ? (
                                  <Trans>Complete purchase</Trans>
                                ) : (
                                  <Trans>Buy now</Trans>
                                )}
                              </Button>
                            </Link>
                          )}
                        {(!seller?.status || seller.status === 'active') &&
                          listing.pricing === 'subscription' &&
                          (data?.my_subscription ? (
                            <div className='space-y-2'>
                              <p className='text-muted-foreground text-sm'>
                                <Trans>
                                  You are already subscribed to this listing.
                                </Trans>
                              </p>
                              <Link
                                to={APP_ROUTES.SUBSCRIPTIONS}
                                className='block'
                              >
                                <Button variant='outline' className='w-full'>
                                  <Bell className='me-1 size-4' />
                                  <Trans>Manage subscription</Trans>
                                </Button>
                              </Link>
                            </div>
                          ) : (
                            <Link
                              to={APP_ROUTES.CHECKOUT(listing.id)}
                              className='block'
                            >
                              <Button className='w-full'>
                                <Bell className='me-1 size-4' />
                                <Trans>Subscribe</Trans>
                              </Button>
                            </Link>
                          ))}
                        {data?.my_reservation && (
                          <Button
                            variant='outline'
                            className='w-full'
                            onClick={handleCancelCheckout}
                            loading={cancellingCheckout}
                            icon={<X className='size-4' />}
                          >
                            <Trans>Cancel checkout</Trans>
                          </Button>
                        )}
                      </div>
                      <div className='flex items-center gap-2 pt-1'>
                        <Button
                          variant='outline'
                          className='flex-1'
                          onClick={handleMessageSeller}
                        >
                          <MessageCircle className='me-1 size-4' />
                          <Trans context='verb'>Message</Trans>
                        </Button>
                        <SavedButton
                          listing={listing}
                          size='md'
                          variant='inline'
                        />
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant='outline'
                              size='icon'
                              aria-label={
                                alreadyReported
                                  ? t`Already reported`
                                  : t`Report this listing`
                              }
                              disabled={alreadyReported}
                              onClick={() => setReportOpen(true)}
                            >
                              <Flag className='size-4' />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            {alreadyReported
                              ? t`Already reported`
                              : t`Report this listing`}
                          </TooltipContent>
                        </Tooltip>
                      </div>
                    </div>
                  )}
                {isOwner && (data?.threads ?? 0) > 0 && (
                  <Link to={APP_ROUTES.MESSAGES}>
                    <Button variant='outline' className='w-full'>
                      <MessageCircle className='me-1 size-4' />
                      <Trans>Messages ({data.threads})</Trans>
                    </Button>
                  </Link>
                )}
              </CardContent>
            </Card>

            {/* Seller card */}
            {seller && (
              <Link to={APP_ROUTES.PROFILE(seller.id, seller.fingerprint)}>
                <Card className='hover:border-primary/30 rounded-lg transition-all hover:shadow-md'>
                  <CardContent className='space-y-3 p-4'>
                    <p className='text-muted-foreground text-xs'>
                      <Trans>Seller</Trans>
                    </p>
                    <p className='flex items-center gap-2 font-medium'>
                      <EntityAvatar
                        src={`${getAppPath()}/-/user/${seller.id}/asset/avatar`}
                        styleUrl={`${getAppPath()}/-/user/${seller.id}/asset/style`}
                        seed={seller.id}
                        name={seller.name || t`Anonymous seller`}
                        size='md'
                      />
                      <span className='flex items-center gap-1'>
                        {seller.name || t`Anonymous seller`}
                        {!!seller.onboarded && (
                          <BadgeCheck className='size-4 text-green-600 dark:text-green-400' />
                        )}
                      </span>
                    </p>
                    {seller.rating > 0 && (
                      <RatingStars
                        rating={seller.rating}
                        reviews={seller.reviews}
                      />
                    )}
                    {seller.location && (
                      <p className='text-muted-foreground text-xs'>
                        <MapPin className='me-1 inline size-3' />
                        {locationName(seller.location)}
                      </p>
                    )}
                    <p className='text-muted-foreground text-xs'>
                      <Plural
                        value={seller.sales}
                        one='# sale'
                        other='# sales'
                      />
                    </p>
                  </CardContent>
                </Card>
              </Link>
            )}

            {/* A buyer who ordered sees it too, without its moderation
                entries, which the Comptroller leaves out for them. */}
            {(isOwner || data?.my_order) && (
              <AuditTimeline kind='listing' object={listing.id} />
            )}
          </div>
        </div>

        <ConfirmDialog
          open={reportOpen}
          onOpenChange={setReportOpen}
          title={t`Report listing`}
          desc=''
          handleConfirm={handleReport}
          confirmText={t`Submit report`}
          icon={<Send className='size-4' />}
          destructive
          isLoading={reporting}
        >
          <div className='space-y-3'>
            <div className='space-y-2'>
              <Label>
                <Trans>Reason</Trans>
              </Label>
              <Select value={reportReason} onValueChange={setReportReason}>
                <SelectTrigger className='w-full'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REPORT_REASONS.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className='space-y-2'>
              <Label htmlFor='reportDetails'>
                <Trans>Details</Trans>
              </Label>
              <Textarea
                id='reportDetails'
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                rows={3}
              />
            </div>
          </div>
        </ConfirmDialog>
      </Main>
      <MessageSheet
        listingId={listing.id}
        listingTitle={listing.title}
        threadId={routeThreadId}
        open={messageOpen}
        onOpenChange={setMessageOpen}
      />
    </>
  )
}

function AuctionPanel({
  auction,
  listing,
  isOwner,
  myOrder,
  bids,
  sellerActive,
  skew,
}: {
  auction: Auction
  listing: { id: string; price: number; currency: string }
  isOwner: boolean
  myOrder: { id: string; status: string } | null
  bids: Bid[]
  sellerActive: boolean
  // The server's clock less this one's: the auction closes on the server's.
  skew: number
}) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const router = useRouter()
  const formatPrice = useFormatPrice()
  const { formatTimestamp } = useFormat()
  const isLoggedIn = useAuthStore((s) => s.isAuthenticated)
  const isWinner = !!auction.mine
  const [bidAmount, setBidAmount] = useState('')
  const [bidError, setBidError] = useState<string | null>(null)
  const [ceilingAmount, setCeilingAmount] = useState('')
  const [ceilingError, setCeilingError] = useState<string | null>(null)
  const [bidding, setBidding] = useState(false)
  const [bidAction, setBidAction] = useState<'bid' | 'instant' | null>(null)
  // A bid waiting on the bidder's word that it is the purchase it will be.
  const [pending, setPending] = useState<{
    amount: number
    ceiling: number
  } | null>(null)

  const remaining = auction.closes - serverNow(skew)
  // The close has passed on this page's estimate of the server's clock, but
  // the server's last answer still has the auction open: it is asked again,
  // a few times, until it says how the auction ended or that its close moved
  // (a bid near the end extends it).
  const closing = auction.status === 'active' && remaining <= 0
  useClosingReread(closing, auction, () => void router.invalidate())

  const currentBid = auction.bid > 0 ? auction.bid : listing.price
  const minBid = auction.bid > 0 ? auction.bid + 1 : listing.price
  // The count of bids on the auction, from a Comptroller that sends it.
  const bidCount = typeof auction.bids === 'number' ? auction.bids : null

  // The Comptroller turns a bid whose amount or maximum reaches the buy-now
  // price into an immediate purchase at that price: the auction ends and the
  // bidder has 96 hours to pay. So the bidder is asked first.
  function handleBid() {
    const amount = toMinorUnits(bidAmount, listing.currency)
    if (amount < minBid) {
      toast.error(
        t`Bid must be at least ${formatPrice(minBid, listing.currency)}`
      )
      return
    }
    const ceiling = ceilingAmount
      ? toMinorUnits(ceilingAmount, listing.currency)
      : 0
    if (ceiling > 0 && ceiling < amount) {
      toast.error(t`Maximum bid must be at least your bid amount`)
      return
    }
    if (
      auction.instant > 0 &&
      (amount >= auction.instant || ceiling >= auction.instant)
    ) {
      setPending({ amount, ceiling })
      return
    }
    void placeBid(amount, ceiling)
  }

  async function placeBid(amount: number, ceiling: number) {
    setBidding(true)
    setBidAction('bid')
    try {
      const result = await bidsApi.place({
        auction: auction.id,
        amount,
        ceiling,
      })
      setPending(null)
      if (result.instant) {
        toast.success(t`Purchase confirmed — complete payment`)
        navigate({ to: APP_ROUTES.CHECKOUT(listing.id) })
      } else if (result.outbid) {
        const newBid = formatPrice(
          result.current_bid ?? amount,
          listing.currency
        )
        toast.error(
          t`Your bid was placed but immediately outbid. Another bidder has a higher maximum. Their bid is now ${newBid}.`
        )
        setBidAmount('')
        setCeilingAmount('')
        await router.invalidate()
      } else {
        toast.success(t`Bid placed`)
        setBidAmount('')
        setCeilingAmount('')
        await router.invalidate()
      }
    } catch (err) {
      toast.error(getErrorMessage(err, t`Failed to place bid`))
    } finally {
      setBidding(false)
      setBidAction(null)
    }
  }

  if (auction.status === 'ended_sold') {
    return (
      <div className='space-y-3'>
        <div className='rounded-lg bg-green-50 p-3 dark:bg-green-900/20'>
          <p className='text-sm font-medium'>
            {isWinner ? (
              <Trans>You won this auction</Trans>
            ) : (
              <Trans>Auction ended</Trans>
            )}
          </p>
          <p className='text-sm'>
            <Trans>Sold for {formatPrice(auction.bid, listing.currency)}</Trans>
          </p>
          {isOwner && (
            <p className='text-muted-foreground mt-1 text-xs'>
              <Trans>Waiting for buyer to complete payment</Trans>
            </p>
          )}
        </div>
        {isWinner && myOrder ? (
          <Link to={APP_ROUTES.PURCHASE(myOrder.id)}>
            <Button className='w-full' variant='outline'>
              <Eye className='me-1 size-4' />
              <Trans>View your order</Trans>
            </Button>
          </Link>
        ) : isWinner ? (
          <Link to={APP_ROUTES.CHECKOUT(listing.id)}>
            <Button className='w-full'>
              <CreditCard className='size-4' />
              <Trans>Complete purchase</Trans>
            </Button>
          </Link>
        ) : null}
      </div>
    )
  }

  if (auction.status === 'ended_unsold') {
    // The Comptroller ends an auction unsold for one of three reasons: no
    // bids, the reserve not met, or no winning bid.
    const reserved = auction.has_reserve ?? auction.reserve > 0
    return (
      <div className='rounded-lg bg-amber-50 p-3 dark:bg-amber-900/20'>
        <p className='text-sm font-medium'>
          <Trans>Auction ended</Trans>
        </p>
        <p className='text-muted-foreground text-sm'>
          {bidCount === 0 ? (
            <Trans>No bids</Trans>
          ) : reserved && !auction.reserve_met ? (
            <Trans>Reserve not met</Trans>
          ) : (
            <Trans>Ended without a sale</Trans>
          )}
        </p>
      </div>
    )
  }

  // The winner's payment window passed: the Comptroller has expired the
  // listing and the winning bid and takes no payment for it any more, so the
  // winner is told the sale lapsed and offered nothing to pay.
  if (auction.status === 'payment_overdue') {
    return (
      <div className='space-y-3'>
        <div className='rounded-lg bg-red-50 p-3 dark:bg-red-900/20'>
          <p className='text-sm font-medium'>
            {isWinner && !myOrder
              ? t`You did not pay in time, so this sale has lapsed`
              : t`Auction ended — buyer did not pay`}
          </p>
          {isOwner && (
            <p className='text-muted-foreground mt-1 text-xs'>
              <Trans>You can relist this item</Trans>
            </p>
          )}
        </div>
        {isWinner && myOrder && (
          <Link to={APP_ROUTES.PURCHASE(myOrder.id)}>
            <Button variant='outline' className='w-full'>
              <Trans>View your order</Trans>
            </Button>
          </Link>
        )}
      </div>
    )
  }

  if (auction.status === 'scheduled') {
    const opensIn = auction.opens - serverNow(skew)
    if (opensIn <= 0) {
      return (
        <div className='bg-primary/5 dark:bg-primary/10 rounded-lg p-3'>
          <p className='text-sm font-medium'>
            <Trans>Auction is opening…</Trans>
          </p>
          <Button
            variant='outline'
            size='sm'
            className='mt-2'
            onClick={() => router.invalidate()}
          >
            <RefreshCw className='size-3.5' />
            <Trans>Refresh</Trans>
          </Button>
        </div>
      )
    }
    return (
      <div className='bg-primary/5 dark:bg-primary/10 rounded-lg p-3'>
        <p className='text-sm font-medium'>
          <Trans>Auction opens in</Trans>
        </p>
        <p className='font-mono text-lg'>
          <Countdown
            target={auction.opens}
            skew={skew}
            onExpire={() => router.invalidate()}
          />
        </p>
      </div>
    )
  }

  if (closing) {
    return (
      <div className='bg-primary/5 dark:bg-primary/10 rounded-lg p-3'>
        <p className='text-sm font-medium'>
          <Trans>Auction is closing…</Trans>
        </p>
        <Button
          variant='outline'
          size='sm'
          className='mt-2'
          onClick={() => router.invalidate()}
        >
          <RefreshCw className='size-3.5' />
          <Trans>Refresh</Trans>
        </Button>
      </div>
    )
  }

  return (
    <div className='space-y-4'>
      <div className='bg-muted rounded-lg p-4'>
        <div className='flex items-center justify-between'>
          <span className='text-muted-foreground text-sm'>
            <Trans>Current bid</Trans>
          </span>
          <span className='font-semibold'>
            {formatPrice(currentBid, listing.currency)}
          </span>
        </div>
        <div className='mt-2 flex items-center justify-between'>
          <span className='text-muted-foreground text-sm'>
            <Trans>Time left</Trans>
          </span>
          <span className='font-mono text-sm' aria-live='polite'>
            <Countdown
              target={auction.closes}
              skew={skew}
              onExpire={() => router.invalidate()}
            />
          </span>
        </div>
        {(bidCount !== null || auction.has_reserve) && (
          <p className='text-muted-foreground mt-2 text-xs'>
            {bidCount !== null && (
              <Plural value={bidCount} one='# bid' other='# bids' />
            )}
            {bidCount !== null && auction.has_reserve && ' · '}
            {auction.has_reserve &&
              (auction.reserve_met ? t`reserve met` : t`reserve not yet met`)}
          </p>
        )}
        {bids.length > 0 && (
          <details className='mt-3'>
            <summary className='text-muted-foreground hover:text-foreground cursor-pointer text-xs'>
              <Trans>Bid history</Trans>
            </summary>
            <ul className='mt-2 space-y-1.5 text-xs'>
              {bids.map((b) => (
                <li key={b.id} className='flex justify-between gap-2'>
                  <span className='text-muted-foreground shrink-0'>
                    {b.mine ? t`Your bid` : ''}
                  </span>
                  <span className='shrink-0'>
                    {formatPrice(b.amount, listing.currency)}
                  </span>
                  <span className='text-muted-foreground shrink-0'>
                    {formatTimestamp(b.created)}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      {!isOwner && remaining > 0 && !sellerActive && (
        <p className='text-muted-foreground text-sm'>
          <Trans>This seller is not currently accepting new bids.</Trans>
        </p>
      )}
      {!isOwner && remaining > 0 && sellerActive && !isLoggedIn && (
        <Button className='w-full' onClick={() => shellNavigateTop('/')}>
          <LogIn className='me-1 size-4' />
          <Trans>Log in to bid</Trans>
        </Button>
      )}
      {!isOwner &&
        remaining > 0 &&
        sellerActive &&
        isLoggedIn &&
        (() => {
          const dec = currencyDecimals(listing.currency)
          const re = dec === 0 ? /^\d*$/ : new RegExp(`^\\d*\\.?\\d{0,${dec}}$`)
          const invalidHint =
            dec === 0 ? t`Whole numbers only` : t`Up to ${dec} decimal places`
          return (
            <div className='space-y-3'>
              <div className='space-y-1'>
                <Label htmlFor='bidAmount'>
                  <Trans>
                    Your bid (minimum {formatPrice(minBid, listing.currency)})
                  </Trans>
                </Label>
                <Input
                  id='bidAmount'
                  inputMode={dec === 0 ? 'numeric' : 'decimal'}
                  value={bidAmount}
                  aria-invalid={!!bidError}
                  aria-describedby={bidError ? 'bidAmount-error' : undefined}
                  onChange={(e) => {
                    const val = e.target.value
                    if (val !== '' && !re.test(val)) {
                      setBidError(invalidHint)
                      return
                    }
                    setBidError(null)
                    setBidAmount(val)
                  }}
                />
                {bidError && (
                  <p
                    id='bidAmount-error'
                    className='text-destructive text-xs'
                    role='alert'
                  >
                    {bidError}
                  </p>
                )}
              </div>
              <div className='space-y-1'>
                <Label htmlFor='ceilingAmount'>
                  <Trans>Maximum bid (optional)</Trans>
                </Label>
                <Input
                  id='ceilingAmount'
                  inputMode={dec === 0 ? 'numeric' : 'decimal'}
                  value={ceilingAmount}
                  aria-invalid={!!ceilingError}
                  aria-describedby={
                    ceilingError ? 'ceilingAmount-error' : undefined
                  }
                  onChange={(e) => {
                    const val = e.target.value
                    if (val !== '' && !re.test(val)) {
                      setCeilingError(invalidHint)
                      return
                    }
                    setCeilingError(null)
                    setCeilingAmount(val)
                  }}
                />
                {ceilingError && (
                  <p
                    id='ceilingAmount-error'
                    className='text-destructive text-xs'
                    role='alert'
                  >
                    {ceilingError}
                  </p>
                )}
                <p className='text-muted-foreground mt-1 text-xs'>
                  <Trans>
                    We'll automatically raise your bid by the smallest amount
                    needed to stay ahead, up to this maximum.
                  </Trans>
                </p>
              </div>
              <p className='text-muted-foreground text-xs'>
                <Trans>
                  Another bidder may have a hidden maximum. To beat them,
                  increase your bid or set your own maximum and we'll raise it
                  for you.
                </Trans>
              </p>
              <Button
                className='w-full'
                onClick={handleBid}
                loading={bidAction === 'bid'}
                icon={<Gavel className='size-4' />}
                disabled={bidding || !bidAmount}
              >
                {t`Place bid`}
              </Button>
              {auction.instant > 0 && (
                <Button
                  variant='outline'
                  className='w-full'
                  loading={bidAction === 'instant'}
                  icon={<ShoppingCart className='me-1 size-4' />}
                  disabled={bidding}
                  onClick={async () => {
                    setBidding(true)
                    setBidAction('instant')
                    try {
                      const result = await bidsApi.place({
                        auction: auction.id,
                        amount: auction.instant,
                      })
                      if (result.instant) {
                        toast.success(t`Purchase confirmed — complete payment`)
                        navigate({ to: APP_ROUTES.CHECKOUT(listing.id) })
                      }
                    } catch (err) {
                      toast.error(getErrorMessage(err, t`Failed to buy`))
                    } finally {
                      setBidding(false)
                      setBidAction(null)
                    }
                  }}
                >
                  <Trans>
                    Buy it now —{' '}
                    {formatPrice(auction.instant, listing.currency)}
                  </Trans>
                </Button>
              )}
            </div>
          )
        })()}
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title={t`Buy it now?`}
        desc={t`Your bid reaches the buy-now price, so it buys the item now for ${formatPrice(auction.instant, listing.currency)}. You then have 96 hours to pay.`}
        handleConfirm={() => {
          if (pending) void placeBid(pending.amount, pending.ceiling)
        }}
        confirmText={t`Buy now`}
        icon={<ShoppingCart className='size-4' />}
        isLoading={bidding}
      />
    </div>
  )
}

function RejectionCard({
  listing,
  appealPending,
}: {
  listing: Listing
  appealPending: boolean
}) {
  const { t } = useLingui()
  const [reason, setReason] = useState('')
  const [submitted, setSubmitted] = useState(appealPending)
  const [submitting, setSubmitting] = useState(false)

  async function handleAppeal() {
    if (!reason.trim()) return
    setSubmitting(true)
    try {
      await toastAction(listingsApi.appeal(listing.id, reason), {
        loading: t`Submitting appeal...`,
        success: t`Appeal submitted`,
        error: (e) => getErrorMessage(e, t`Failed to submit appeal`),
      })
      setSubmitted(true)
    } catch {
      // toastAction already showed error
    } finally {
      setSubmitting(false)
    }
  }

  const onHold = listing.moderation === 'hold'
  const headline = onHold
    ? t`This listing is on hold pending review`
    : t`This listing was rejected`

  return (
    <Card className='rounded-lg border-red-200 dark:border-red-900'>
      <CardContent className='space-y-3 p-4'>
        <p className='text-sm font-medium text-red-700 dark:text-red-400'>
          {headline}
        </p>
        {listing.notes && (
          <p className='text-muted-foreground text-sm'>{listing.notes}</p>
        )}
        {submitted ? (
          <p className='text-muted-foreground text-sm'>
            <Trans>Appeal submitted</Trans>
          </p>
        ) : (
          <>
            <Textarea
              placeholder={t`Why should this listing be reconsidered?`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <Button
              size='sm'
              onClick={handleAppeal}
              loading={submitting}
              icon={<Send className='size-4' />}
              disabled={!reason.trim()}
            >
              {t`Submit appeal`}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function ApprovalCard({ listing }: { listing: Listing }) {
  return (
    <Card className='rounded-lg border-green-200 dark:border-green-900'>
      <CardContent className='space-y-2 p-4'>
        <p className='text-sm font-medium text-green-700 dark:text-green-400'>
          <Trans>Approved by staff</Trans>
        </p>
        <p className='text-muted-foreground text-sm whitespace-pre-wrap'>
          {listing.notes}
        </p>
      </CardContent>
    </Card>
  )
}

function WarningCard({
  warnings,
}: {
  warnings: Array<{ reason: string; created: number }>
}) {
  const reasonText = useReasonText()
  return (
    <Card className='rounded-lg border-amber-200 dark:border-amber-900'>
      <CardContent className='space-y-2 p-4'>
        <p className='text-sm font-medium text-amber-700 dark:text-amber-400'>
          <Plural
            value={warnings.length}
            _1='Warning from staff'
            other='Warnings from staff'
          />
        </p>
        {warnings.map((w, i) => (
          <p
            key={i}
            className='text-muted-foreground text-sm whitespace-pre-wrap'
          >
            {reasonText(w.reason)}
          </p>
        ))}
      </CardContent>
    </Card>
  )
}
