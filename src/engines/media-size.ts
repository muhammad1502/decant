import type { Format } from '../formats'
import type { Settings } from '../settings'
import type { Probe } from './media-args'

/** These keep nearly everything on purpose, so they can't be held to a size. */
const FREE = new Set(['copy', 'ffv1', 'prores', 'mjpeg'])
const STEPS = [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
const step = (kbps: number) => STEPS.filter((n) => n <= kbps).pop() ?? 8
const slower = (s: Settings, p: Probe, most: number) => ((Number(s.fps) || p.fps || 30) > most ? String(most) : s.fps)

/** Whether the size choice does anything for this file. */
export const sized = (to: Format, s: Settings) => s.size !== 'quality' && s.size !== undefined && (to.family !== 'video' || !FREE.has(s.videoCodec)) && !['jpg', 'png', 'apng'].includes(to.id)

/** `part` is how much of the limit to aim for. It drops each time a try comes out too large. Null means no lower step is left. */
export function withSize(to: Format, s: Settings, p: Probe, length: number, part = 1, tries = 0): Settings | null {
  const tiny = s.size === 'tiny'
  if (to.family === 'image') {
    if (s.size !== 'limit') return { ...s, most: tiny ? 160 : 240, fps: slower(s, p, tiny ? 10 : 12), colors: String(Math.min(Number(s.colors) || 256, tiny ? 64 : 128)), quality: tiny ? 40 : 60 }
    if (!tries) return s
    const most = Math.round((Number(s.height) || p.height || 360) * Math.sqrt(part))
    return most < 24 ? null : { ...s, most, ...(tries > 1 ? { fps: slower(s, p, 10), colors: '64', quality: 50 } : {}) }
  }
  if (to.family === 'audio') {
    if (s.size !== 'limit') return { ...s, audioBitrate: tiny ? '48' : '96' }
    if (!length) return s
    const best = p.bitrate ? Math.max(64, p.bitrate * 1.25) : 256
    const kbps = Math.min(256, best, ((s.limitKB * 8) / length) * 0.97 * part)
    if (kbps < 6) return null
    // These two take any rate. The others only know fixed steps.
    const any = ['opus', 'm4a', 'm4r', 'aac'].includes(to.id)
    return { ...s, audioBitrate: String(any ? Math.max(8, Math.floor(kbps)) : step(kbps)), ...(kbps < 56 && s.channels === '0' ? { channels: '1' } : {}), ...(kbps < 40 && s.sampleRate === '0' && !['ac3', 'eac3', 'mp2'].includes(to.id) ? { sampleRate: '22050' } : {}), keepCover: s.keepCover && tries < 2 }
  }
  if (s.size !== 'limit') return { ...s, quality: tiny ? 35 : 55, most: tiny ? 480 : 720, audioBitrate: tiny ? '64' : '96' }
  if (!length) return s
  const all = ((s.limitKB * 8) / length) * 0.94 * part
  const sound = s.mute || !p.hasAudio ? 0 : step(Math.max(32, Math.min(160, all * 0.15)))
  // A generous limit is no reason to make the file larger than it was.
  const kbps = Math.floor(Math.min(all - sound, p.bitrate ? Math.max(300, p.bitrate * 1.5) : Infinity))
  if (kbps < 12) return null
  const height = Number(s.height) || p.height, width = (p.width * height) / (p.height || 1)
  const each = (kbps * 1000) / Math.max(1, width * height * (Number(s.fps) || p.fps || 30))
  // Below about 0.05 bits for each dot, a smaller sharp picture beats a large one full of blocks.
  return { ...s, kbps, audioBitrate: String(sound || 32), quality: 85, ...(s.shrink && each < 0.05 ? { most: Math.max(96, Math.round(height * Math.sqrt(each / 0.05))) } : {}) }
}
