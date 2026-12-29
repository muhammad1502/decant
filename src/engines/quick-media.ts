import {
  AdtsOutputFormat, BlobSource, BufferTarget, Conversion, Input, MATROSKA, MP3, MP4, Mp3OutputFormat, Mp4OutputFormat, MkvOutputFormat, MovOutputFormat, OggOutputFormat, Output, QTFF, WAVE, WEBM, WavOutputFormat, WebMOutputFormat,
  ADTS, OGG, FLAC, canEncodeAudio, type AudioCodec, type OutputFormat, type VideoCodec,
} from 'mediabunny'
import type { Settings } from '../settings'
import { outputLength, type Probe } from './media-args'
import type { Stage } from './fetch'
import { VIDEOS } from './quick'

// The phone's own video chip does the work, through the browser. The full engine takes over when this returns null.

const FORMATS: Record<string, () => OutputFormat> = {
  mp4: () => new Mp4OutputFormat(), m4v: () => new Mp4OutputFormat(), m4a: () => new Mp4OutputFormat(), mov: () => new MovOutputFormat(), webm: () => new WebMOutputFormat(), mkv: () => new MkvOutputFormat(),
  mp3: () => new Mp3OutputFormat(), wav: () => new WavOutputFormat(), opus: () => new OggOutputFormat(), aac: () => new AdtsOutputFormat(),
}
const SOUND: Record<string, AudioCodec> = { mp3: 'mp3', wav: 'pcm-s16', opus: 'opus', webm: 'opus' }

export async function quickMedia(job: { file: Blob; same: boolean; to: string; settings: Settings }, stage: Stage): Promise<Uint8Array | null> {
  const { file, to, settings: s } = job
  const film = VIDEOS.has(to)
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA, MP3, WAVE, ADTS, OGG, FLAC] })
  if (!(await input.canRead())) return null
  const video = film ? await input.getPrimaryVideoTrack() : null
  const audio = film && s.mute ? null : await input.getPrimaryAudioTrack()
  // The full engine explains what is missing.
  if (film ? !video : !audio) return null
  if (video && (await video.hasHighDynamicRange())) return null
  const duration = await input.computeDuration()
  outputLength(s, { duration } as Probe)

  const less = s.size === 'small' || s.size === 'tiny', tiny = s.size === 'tiny'
  const quality = tiny ? 35 : less ? 55 : s.quality
  const sound = SOUND[to] ?? 'aac'
  if (sound === 'mp3' && !(await canEncodeAudio('mp3'))) (await import('@mediabunny/mp3-encoder')).registerMp3Encoder()

  let picture: { codec: VideoCodec; height?: number; width?: number; fit?: 'fill'; frameRate?: number; rotate?: 0 | 90 | 180 | 270; bitrate?: number; forceTranscode?: boolean } | undefined
  if (video) {
    const codec: VideoCodec = to === 'webm' ? 'vp9' : 'avc'
    let w = await video.getDisplayWidth(), h = await video.getDisplayHeight()
    if (Number(s.rotate) % 180) [w, h] = [h, w]
    const stats = await video.computePacketStats(100)
    const height = Math.min(Number(s.height) || h, tiny ? 480 : less ? 720 : Infinity)
    const frameRate = Number(s.fps) || undefined
    const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)
    const size = { width: even((w * height) / h), height: even(height), fit: 'fill' as const }
    // Keeping the film as it is costs nothing and loses nothing, so it is only made again when something changes.
    const again = job.same || less || quality !== 75 || height !== h || !!frameRate || s.rotate !== '0' || s.start > 0
    // 75% is about 6 Mbit/s for 1080p at 30 frames. VP9 needs less for the same look.
    const wanted = size.width * size.height * (frameRate ?? stats.averagePacketRate) * 0.1 * 2 ** ((quality - 75) / 20) * (codec === 'vp9' ? 0.65 : 1)
    picture = { codec, ...(again ? { ...size, frameRate, rotate: Number(s.rotate) as 0, forceTranscode: true } : {}), ...(again || (await video.getCodec()) !== codec ? { bitrate: Math.round(Math.max(100_000, Math.min(wanted, stats.averageBitrate * 1.5))) } : {}) }
  }
  let voice
  if (audio) {
    const rate = await audio.getSampleRate(), channels = await audio.getNumberOfChannels()
    const kbps = less ? (tiny ? (film ? 64 : 48) : 96) : Number(s.audioBitrate)
    const again = job.same || less || kbps !== (film ? 160 : 192)
    voice = {
      codec: sound, ...(sound !== 'pcm-s16' && (again || (await audio.getCodec()) !== sound) ? { bitrate: kbps * 1000 } : {}), ...(again ? { forceTranscode: true } : {}),
      ...(sound === 'opus' ? { sampleRate: 48000 } : sound !== 'pcm-s16' && rate > 48000 ? { sampleRate: 48000 } : {}), ...(sound === 'mp3' && channels > 2 ? { numberOfChannels: 2 } : {}),
    }
  }
  const target = new BufferTarget()
  const work = await Conversion.init({
    input, output: new Output({ format: FORMATS[to](), target }), tracks: 'primary', showWarnings: false,
    video: picture ?? { discard: true }, audio: voice ?? { discard: true },
    ...(s.start || s.end ? { trim: { start: s.start, ...(s.end ? { end: s.end } : {}) } } : {}),
    ...(s.stripMeta ? { tags: { creationTime: null } } : {}),
  })
  if (!work.isValid || work.utilizedTracks.length < Number(!!video) + Number(!!audio)) return null
  work.onProgress = (p) => stage('Converting', Math.min(0.99, p))
  stage('Converting', 0)
  await work.execute()
  return target.buffer && new Uint8Array(target.buffer)
}
