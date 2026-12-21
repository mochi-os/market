// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import { getAppPath, path, tryPath } from '@mochi/web'

export type UserAsset = 'avatar' | 'style'

// A market account's avatar or style, served through this app, or undefined
// for an id that cannot stand as one segment of a path, which the avatar
// draws as initials. The id is the Comptroller's, so it goes through path
// like every other id in a request.
export function userAsset(id: string, asset: UserAsset): string | undefined {
  return tryPath(() => `${getAppPath()}/${path`-/user/${id}/asset/${asset}`}`)
}
