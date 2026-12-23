// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import type { Asset } from '@/types'
import { t } from '@lingui/core/macro'
import {
  toast,
  shellSaveBlob,
  shellOpenExternal,
  type TransferProgress,
} from '@mochi/web'
import { client } from './client'
import { endpoints } from './endpoints'

export const assetsApi = {
  upload: (
    listingId: string,
    file: File,
    onProgress?: (event: TransferProgress) => void
  ) => {
    const formData = new FormData()
    formData.append('listing', String(listingId))
    formData.append('file', file)
    return client
      .post<{ data: Asset }>(endpoints.assets.upload, formData, {
        timeout: 0,
        onUploadProgress: onProgress,
      })
      .then((r) => r.data)
  },

  external: (params: {
    listing: string
    filename: string
    mime: string
    reference: string
  }) =>
    client
      .post<{ data: Asset[] }>(endpoints.assets.external, params)
      .then((r) => r.data),

  remove: (id: string) => client.post<unknown>(endpoints.assets.remove, { id }),

  reorder: (listing: string, ids: string[]) =>
    client.post<unknown>(endpoints.assets.reorder, {
      listing,
      ids: JSON.stringify(ids),
    }),

  download: async (id: string, filename: string, hosting?: string) => {
    if (hosting === 'external') {
      const response = await client.post<{
        data: { asset?: { reference?: string } }
      }>(endpoints.assets.download, { id })
      const url = response.data?.asset?.reference
      if (url) {
        // shellOpenExternal, not shellNavigateExternal: the latter is for
        // crossing between Mochi apps and the shell drops anything off-origin,
        // which an externally hosted asset always is - so the button did
        // nothing at all inside the shell. A new tab escapes the sandbox.
        if (!shellOpenExternal(url)) {
          toast.error(t`Failed to download`)
        }
      }
      return
    }

    const blob = await client.post<Blob>(
      endpoints.assets.download,
      { id },
      {
        responseType: 'blob',
        // A file may be 100 MB, which the client's own 30 seconds would cut
        // off part way on anything but a fast connection.
        timeout: 0,
      }
    )
    // A bare anchor-click save silently no-ops in the shell's sandboxed
    // iframe; shellSaveBlob hands the blob to the parent shell to save.
    if (await shellSaveBlob(blob, filename)) {
      toast.success(t`Downloaded ${filename}`)
    } else {
      toast.error(t`Failed to download`)
    }
  },
}
