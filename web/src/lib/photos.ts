// Copyright © 2026 Mochisoft OÜ
// SPDX-License-Identifier: AGPL-3.0-only
// This file is part of Mochi, licensed under the GNU AGPL v3 with the
// Mochi Application Interface Exception - see license.txt and license-exception.md.
import type { Photo } from '@/types'
import { getAppPath, path, tryPath } from '@mochi/web'

// Which photo routes an address names: the public ones, which the Comptroller
// answers only for a public listing, or the seller's owned ones, which answer
// for every listing of theirs (a draft, one held or rejected by moderation, or
// one whose seller is suspended). The owned routes are asset routes, so a page
// draws them through AssetImage, which carries the asset token.
export type PhotoRoute = 'public' | 'owned'

// A photo's address, its id encoded as one segment; undefined for an id that
// cannot stand as one, so the page leaves the image out.
function photoUrl(
  photo: Photo,
  variant: string,
  route: PhotoRoute
): string | undefined {
  return tryPath(() =>
    route === 'owned'
      ? `${getAppPath()}/${path`-/photo/owned/${photo.id}/${variant}`}`
      : `${getAppPath()}/${path`-/photo/${photo.id}/${variant}`}`
  )
}

export function getThumbnailUrl(
  photo: Photo,
  route: PhotoRoute = 'public'
): string | undefined {
  return photoUrl(photo, 'thumbnail', route)
}

// The 640px variant, for card-sized tiles: the 250px thumbnail blurs there, and
// the preview of a PNG photo is a megabyte or more per card.
export function getMediumUrl(photo: Photo): string | undefined {
  return photoUrl(photo, 'medium', 'public')
}

// The 1280px variant, for the listing page's main photo.
export function getPreviewUrl(
  photo: Photo,
  route: PhotoRoute = 'public'
): string | undefined {
  return photoUrl(photo, 'preview', route)
}

/**
 * What the listing page's gallery draws for the photo at `selected`: the main
 * image at preview size, since its box is at most 26rem tall and a camera
 * photo's original is twenty times its preview; the thumbnail shown blurred
 * under it while it loads; and the previews of the previous and next photos,
 * fetched ahead so that switching shows them at once. Nothing asks for an
 * original. Null when the listing has no photos. route names the public or
 * the seller's owned photo routes.
 */
export function galleryAddresses(
  photos: Photo[],
  selected: number,
  route: PhotoRoute = 'public'
): { main?: string; underlay?: string; ahead: string[] } | null {
  if (photos.length === 0) return null
  const index = photos[selected] ? selected : 0
  const photo = photos[index]
  const ahead: string[] = []
  for (const step of [-1, 1]) {
    const neighbour = (index + step + photos.length) % photos.length
    const address = getPreviewUrl(photos[neighbour], route)
    if (address && neighbour !== index && !ahead.includes(address))
      ahead.push(address)
  }
  return {
    main: getPreviewUrl(photo, route),
    underlay: getThumbnailUrl(photo, route),
    ahead,
  }
}
