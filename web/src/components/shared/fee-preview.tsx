// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import type { Fees } from '@/types'
import { Trans } from '@lingui/react/macro'
import { useFormatPrice, toMinorUnits } from '@/lib/format'

interface FeePreviewProps {
  fees: Fees | null
  price: string
  currency: string
  pricing: string
}

export function FeePreview({
  fees,
  price,
  currency,
  pricing,
}: FeePreviewProps) {
  const formatPrice = useFormatPrice()
  if (!fees) return null
  if (pricing === 'auction') {
    return (
      <p className='text-muted-foreground text-xs'>
        <Trans>
          Mochi takes {fees.platform}% of the final winning bid. Stripe
          processing fees come out of the remainder.
        </Trans>
      </p>
    )
  }

  const numeric = Number(price)
  if (!price || !Number.isFinite(numeric) || numeric <= 0) {
    return (
      <p className='text-muted-foreground text-xs'>
        <Trans>
          Mochi takes {fees.platform}% of each sale. Stripe processing fees come
          out of the remainder.
        </Trans>
      </p>
    )
  }

  const total = toMinorUnits(price, currency)
  const fee = Math.floor((total * fees.platform) / 100)
  const payout = total - fee
  const platform = fees.platform
  const charged = formatPrice(fee, currency)
  const paid = formatPrice(payout, currency)

  // One whole sentence per pricing model, so a translator sees the payout's
  // qualifier inside its sentence.
  return (
    <p className='text-muted-foreground text-xs'>
      {pricing === 'pwyw' ? (
        <Trans>
          Mochi fee ({platform}%):{' '}
          <span className='text-foreground font-medium'>{charged}</span> →
          estimated payout (minimum):{' '}
          <span className='text-foreground font-medium'>~{paid}</span> before
          Stripe processing fees.
        </Trans>
      ) : pricing === 'subscription' ? (
        <Trans>
          Mochi fee ({platform}%):{' '}
          <span className='text-foreground font-medium'>{charged}</span> →
          estimated payout per period:{' '}
          <span className='text-foreground font-medium'>~{paid}</span> before
          Stripe processing fees.
        </Trans>
      ) : (
        <Trans>
          Mochi fee ({platform}%):{' '}
          <span className='text-foreground font-medium'>{charged}</span> →
          estimated payout:{' '}
          <span className='text-foreground font-medium'>~{paid}</span> before
          Stripe processing fees.
        </Trans>
      )}
    </p>
  )
}
