import type { Settings } from '../settings'

// Which films and sounds the browser may convert by itself. Kept apart so asking doesn't load the code that does it.

export const VIDEOS = new Set(['mp4', 'm4v', 'mov', 'webm', 'mkv'])
const SOUNDS = new Set(['mp3', 'm4a', 'wav', 'opus', 'aac'])
const READS = new Set([...VIDEOS, ...SOUNDS, 'ogg', 'flac'])
/** Settings only the full engine understands, with the value that means "not used". */
const PLAIN: Settings = {
  speed: 1, volume: 100, normalize: false, bass: 0, treble: 0, trimSilence: false, fadeIn: 0, fadeOut: 0, crop: 'none', flipH: false, deinterlace: false, denoise: false, sampleRate: '0', channels: '0', bits: '16',
}
export const quickPair = (from: string, to: string) => READS.has(from) && (SOUNDS.has(to) || (VIDEOS.has(to) && VIDEOS.has(from)))
export const quickMediaFits = (from: string, to: string, s: Settings) => quickPair(from, to) && s.size !== 'limit' && Object.keys(PLAIN).every((k) => (s[k] ?? PLAIN[k]) === PLAIN[k])
  && (!VIDEOS.has(to) || (s.pace === 'fast' && s.videoCodec === (to === 'webm' ? 'vp9' : 'h264') && (s.mute || s.audioCodec === (to === 'webm' ? 'opus' : 'aac'))))
