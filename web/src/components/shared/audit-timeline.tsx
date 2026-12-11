// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { useLingui } from '@lingui/react/macro'
import { AuditTimeline as SharedAuditTimeline } from '@mochi/web'
import { auditApi } from '@/api/audit'
import { formatFingerprint, useFormatPrice } from '@/lib/format'
import { useActionLabels, useFormatAuditDetail } from './audit-labels'

interface AuditTimelineProps {
  kind: string
  object: string | number
  title?: string
}

// Binds market's audit vocabulary to the shared timeline. The Comptroller
// names no staff member to a party: such an entry's actor is "staff".
export function AuditTimeline({ kind, object, title }: AuditTimelineProps) {
  const { t } = useLingui()
  const actionLabels = useActionLabels()
  const formatAuditDetail = useFormatAuditDetail()
  const formatPrice = useFormatPrice()

  return (
    <SharedAuditTimeline
      kind={kind}
      object={object}
      title={title}
      fetchAudit={auditApi.all}
      actionLabels={actionLabels}
      actorLabels={{ staff: t({ message: 'Staff', context: 'actor' }) }}
      formatDetail={(data, action) =>
        formatAuditDetail(data, action, formatPrice)
      }
      formatFingerprint={formatFingerprint}
    />
  )
}
