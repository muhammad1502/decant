// Metadata: what a file says about where, when and how it was made, and taking that out.
// The parsers come from Plainframe (github.com/muhammad1502/plainframe). Everything here reads the
// file's own structure, so nothing is decoded or re-encoded: pixels and video frames stay as they are.

import { detectFormat, inspect, type MetaReport, type GroupKey } from './meta'
import { STRIPPABLE, losslessStrip } from './strip'
import { CATEGORIES, CATEGORY_GROUPS, extractKept, hasKept, insertKept, removeSet, type Category } from './keep'
import { cleanVideo, inspectVideo } from './video'

export type { MetaReport, MetaGroup } from './meta'
export { CATEGORY_NAMES, removeSet, type Category } from './keep'

/** Formats Clean can take metadata out of without changing anything else. */
export const CLEAN_IMAGES = new Set(['jpg', 'png', 'webp', 'gif', 'apng'])
export const CLEAN_VIDEOS = new Set(['mp4', 'mov', 'm4v', '3gp', '3g2'])
/** Formats whose metadata can be read. Others are left alone rather than guessed at. */
const READ_IMAGES = new Set([...CLEAN_IMAGES, 'heic', 'avif', 'tiff', 'bmp'])

const isVideoFormat = (id: string) => CLEAN_VIDEOS.has(id)
const MAX_IMAGE = 200e6

/** What a file holds, or null for formats this can't read. */
export async function inspectFile(file: Blob, formatId: string): Promise<MetaReport | null> {
  if (isVideoFormat(formatId)) return inspectVideo(file)
  if (!READ_IMAGES.has(formatId) || file.size > MAX_IMAGE) return null
  return inspect(new Uint8Array(await file.arrayBuffer()))
}

/** Clean, the target: the same file and format with the chosen metadata taken out. */
export async function cleanFile(file: File, formatId: string, settings: Record<string, unknown>): Promise<{ blob: Blob; notes: string[] }> {
  const remove = removeSet(settings)
  if (isVideoFormat(formatId)) return { blob: await cleanVideo(file, remove), notes: [] }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const kind = detectFormat(bytes)
  if (!STRIPPABLE.has(kind)) throw new Error('This file’s contents don’t match its name, so its details can’t be taken out safely.')
  return stripBytes(bytes, kind, remove, settings.keepProfile !== false)
}

async function stripBytes(bytes: Uint8Array, kind: string, remove: Set<Category>, keepIcc: boolean) {
  const kept = remove.size < CATEGORIES.length ? await extractKept(bytes, kind, remove, { redraw: false }) : null
  const report = await inspect(bytes)
  // Kept EXIF already says which way is up, so the separate orientation note would be a duplicate.
  const orientation = kept?.tiff ? 1 : report.orientation
  const out = losslessStrip(bytes, kind, { orientation, hasIcc: report.hasIcc }, { keepIcc })
  if (!hasKept(kept)) return { blob: out.blob, notes: [] }
  const r = await insertKept(out.blob, kind, kept)
  return { blob: r.blob, notes: r.notes }
}

/** Writes the kinds of detail that were chosen to stay into a picture that was drawn again. */
export async function carryOver(from: File, drawn: Blob, settings: Record<string, unknown>): Promise<{ blob: Blob; notes: string[] }> {
  const remove = removeSet(settings)
  if (remove.size === CATEGORIES.length) return { blob: drawn, notes: [] }
  const bytes = new Uint8Array(await from.arrayBuffer())
  const kept = await extractKept(bytes, detectFormat(bytes), remove, { redraw: true })
  return hasKept(kept) ? insertKept(drawn, detectFormat(new Uint8Array(await drawn.slice(0, 64).arrayBuffer())), kept) : { blob: drawn, notes: [] }
}

/** Report groups allowed to stay after a clean. */
export function allowedGroups(remove: Set<Category>, keepIcc: boolean): Set<GroupKey> {
  const allowed = new Set<GroupKey>(keepIcc ? ['icc'] : [])
  for (const c of CATEGORIES) if (!remove.has(c)) for (const g of CATEGORY_GROUPS[c]) allowed.add(g)
  return allowed
}

export interface Checked { report: MetaReport; left: string[] }

/**
 * Reads a finished file back. When it should carry no metadata but still does, takes the rest out
 * without re-encoding (image formats the stripper knows, and MP4 or MOV), then reads it again.
 */
export async function checkOutput(blob: Blob, formatId: string, remove: Set<Category>, keepIcc: boolean): Promise<{ blob: Blob; checked: Checked } | null> {
  const allowed = allowedGroups(remove, keepIcc)
  // A kept place or date can live in an XMP packet. With nothing else named in it, the packet is only its wrapper.
  const wraps = !remove.has('location') || !remove.has('dates')
  const leftOf = (r: MetaReport) => r.groups.filter((g) => !allowed.has(g.key) && !(wraps && g.key === 'xmp' && g.items.every(([name]) => name === 'XMP packet'))).map((g) => g.title)
  const first = await inspectFile(blob, formatId)
  if (!first) return null
  if (!leftOf(first).length) return { blob, checked: { report: first, left: [] } }
  let fixed: Blob | null = null
  if (isVideoFormat(formatId)) fixed = await cleanVideo(new File([blob], 'video'), remove)
  else {
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const kind = detectFormat(bytes)
    if (STRIPPABLE.has(kind)) fixed = (await stripBytes(bytes, kind, remove, keepIcc)).blob
  }
  if (!fixed) return { blob, checked: { report: first, left: leftOf(first) } }
  const again = (await inspectFile(fixed, formatId))!
  return { blob: fixed, checked: { report: again, left: leftOf(again) } }
}
