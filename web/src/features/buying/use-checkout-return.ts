// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { useEffect, useRef } from 'react'
import { useRouter, useSearch } from '@tanstack/react-router'
import { useLingui } from '@lingui/react/macro'
import { getErrorMessage, toast } from '@mochi/web'
import { checkoutApi } from '@/api/orders'

// useCheckoutReturn(success): On return from Stripe Checkout the address
// carries the session Stripe completed (?session=cs_...). Ask the Comptroller
// what became of it, rather than trust the address: it looks the session up at
// Stripe and fulfils a paid one as the webhook would, so the order or
// subscription exists by the time the list is read again. success is the
// translated message for a paid session. Nothing else in the address (a bare
// ?paid=1) means anything; both are taken out of it once read.
export function useCheckoutReturn(success: string) {
  const { t } = useLingui()
  const router = useRouter()
  const search = useSearch({ strict: false }) as {
    session?: unknown
    paid?: unknown
  }
  const session = typeof search.session === 'string' ? search.session : ''
  const returned = search.session !== undefined || search.paid !== undefined
  // A session is asked about once, however often the effect runs.
  const asked = useRef('')

  useEffect(() => {
    if (!returned) return
    window.history.replaceState(null, '', window.location.pathname)
    if (!session || asked.current === session) return
    asked.current = session
    checkoutApi
      .confirm(session)
      .then((result) => {
        if (result.status === 'paid') {
          toast.success(success)
          void router.invalidate()
        } else if (result.status === 'processing') {
          toast.info(t`Payment processing`)
        } else {
          toast.error(t`Payment not completed`)
        }
      })
      .catch((err) => {
        toast.error(getErrorMessage(err, t`Failed to check the payment`))
      })
  }, [returned, session, success, router, t])
}
