import { FFmpeg } from '@ffmpeg/ffmpeg'
import coreUrl from '@ffmpeg/core?url'
import wasmUrl from '@ffmpeg/core/wasm?url'
import coreMtUrl from '@ffmpeg/core-mt?url'
import wasmMtUrl from '@ffmpeg/core-mt/wasm?url'
import type { Format } from '../formats'
import type { Settings } from '../settings'
import { mediaArgs, outputLength, type Probe } from './media-args'
import { sized, withSize } from './media-size'
import { sizeText } from './size-text'
import { engineCached, type Stage } from './fetch'

let engine: FFmpeg | undefined
let queue: Promise<unknown> = Promise.resolve()

/** One film at a time: each already uses several cores. */
export function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work)
  queue = next.catch(() => {})
  return next
}

/** The file that waits for the engine. It is told about a download that began before it, too. */
let waiting: Stage = () => {}
async function load() {
  if (engine?.loaded) return engine
  const stage: Stage = (text, part) => waiting(text, part)
  stage('Loading the video engine')
  engine = new FFmpeg()
  // Android web views can't share memory, so the app leaves the multi-core engine out.
  const many = self.crossOriginIsolated && !('DecantAndroid' in self)
  await engineCached(new URL(many ? wasmMtUrl : wasmUrl, location.href).href, 'video', many ? 32917582 : 34716119, stage)
  await engine.load(many
    ? { coreURL: new URL(coreMtUrl, location.href).href, wasmURL: new URL(wasmMtUrl, location.href).href }
    : { coreURL: new URL(coreUrl, location.href).href, wasmURL: new URL(wasmUrl, location.href).href })
  return engine
}

export const warmMedia = () => exclusive(load).catch(() => {})

const fraction = (r = '0/1') => { const [a, b] = r.split('/').map(Number); return b ? a / b : 0 }

async function probe(ff: FFmpeg, path: string): Promise<Probe> {
  await ff.ffprobe(['-v', 'error', '-show_format', '-show_streams', '-of', 'json', path, '-o', 'probe.json'])
  const info = JSON.parse((await ff.readFile('probe.json', 'utf8')) as string)
  const streams: Record<string, any>[] = info.streams ?? []
  const cover = streams.some((s) => s.codec_type === 'video' && s.disposition?.attached_pic)
  const video = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic)
  const audio = streams.find((s) => s.codec_type === 'audio')
  if (!streams.length) throw new Error('Nothing playable was found in this file. It may be damaged or cut short.')
  return {
    duration: Number(info.format?.duration) || Number(video?.duration ?? audio?.duration) || 0,
    width: video?.width ?? 0, height: video?.height ?? 0, fps: fraction(video?.r_frame_rate),
    hasVideo: !!video, hasAudio: !!audio, cover, sampleRate: Number(audio?.sample_rate) || 0, channels: audio?.channels ?? 0, bitrate: (Number(info.format?.bit_rate) || 0) / 1000,
    subtitles: streams.filter((s) => s.codec_type === 'subtitle').length,
  }
}

function explain(log: string[]) {
  const line = [...log].reverse().find((l) => /error|invalid|unsupported|not (currently )?supported|could not|incorrect/i.test(l) && !/Error (sending|submitting|opening output)|Conversion failed|Terminating|exit/i.test(l))
  if (/not currently supported in container|codec not supported|Tag .* incompatible|Only .* supported/i.test(log.join('\n'))) return 'The original video or sound can’t be kept inside this format. Choose a codec instead of keeping the original.'
  return `The file could not be converted. ${line?.replace(/^\[[^\]]*\]\s*/, '') ?? 'It may be damaged.'}`
}

export function convertMedia(file: Blob, from: Format, to: Format, s: Settings, stage: Stage, signal: AbortSignal): Promise<{ suffix: string; bytes: Uint8Array }[]> {
  if (!engine?.loaded) waiting = stage
  return exclusive(async () => {
    signal.throwIfAborted()
    const ff = await load()
    const log: string[] = []
    let length = 0
    const onLog = ({ message }: { message: string }) => { log.push(message); if (log.length > 200) log.shift() }
    const onProgress = ({ time }: { time: number }) => { if (length) stage('Converting', Math.min(0.99, Math.max(0, time / 1e6 / length))) }
    // Ending the worker is the only way to stop at once; the next film starts a new one.
    const stop = () => { ff.terminate(); engine = undefined }
    signal.addEventListener('abort', stop, { once: true })
    ff.on('log', onLog)
    ff.on('progress', onProgress)
    const input = `in.${from.exts[0]}`
    try {
      stage('Reading')
      await ff.writeFile(input, new Uint8Array(await file.arrayBuffer()))
      const read = from.engine === 'subs' ? ['-f', from.reader] : []
      if (from.engine === 'subs') {
        const out = to.id === 'txt' ? 'out.srt' : `out.${to.exts[0]}`
        const code = await ff.exec(['-y', ...(s.shift ? ['-itsoffset', String(s.shift)] : []), ...read, '-i', input, '-f', to.id === 'txt' ? 'srt' : to.writer, out])
        if (code) throw new Error(explain(log))
        return [{ suffix: '', bytes: await take(ff, out) }]
      }
      const p = await probe(ff, input)
      const fit = to.engine !== 'subs' && sized(to, s)
      const plan = mediaArgs(from, to, (fit && withSize(to, s, p, outputLength(s, p))) || s, p)
      length = to.engine === 'subs' ? p.duration : outputLength(s, p)
      stage('Converting', 0)
      const out = plan.many ? `out-%04d.${plan.ext}` : `out.${plan.ext}`
      const make = async (args = plan) => { if (await ff.exec(['-y', ...args.input, '-i', input, ...args.output, out])) throw new Error(explain(log)) }
      if (fit && s.size === 'limit') {
        // How well a film packs is only known once it is made, so a try that is too large sets the aim of the next.
        const limit = s.limitKB * 1000
        let part = 1, smallest = Infinity
        for (let tries = 0; tries < 8; tries++) {
          const next = withSize(to, s, p, length, part, tries)
          if (!next) break
          if (tries) stage('Making it smaller', 0)
          await make(mediaArgs(from, to, next, p))
          const made = await take(ff, out)
          if (made.length <= limit) return [{ suffix: '', bytes: made }]
          smallest = Math.min(smallest, made.length)
          part *= Math.min(0.9, (limit / made.length) * 0.95)
        }
        throw new Error(`${sizeText(limit)} is too small for ${to.family === 'audio' ? 'a sound' : 'a clip'} this long.${Number.isFinite(smallest) ? ` The smallest it reached was ${sizeText(smallest)}.` : ''} Make it shorter, or allow a larger file.`)
      }
      await make()
      if (!plan.many) return [{ suffix: '', bytes: await take(ff, out) }]
      const names = (await ff.listDir('/')).filter((n) => !n.isDir && n.name.startsWith('out-')).map((n) => n.name).sort()
      const all = []
      for (const [i, n] of names.entries()) all.push({ suffix: ` ${i + 1}`, bytes: await take(ff, n) })
      if (!all.length) throw new Error('No frames were saved. Try a shorter interval.')
      return all
    } catch (e) {
      if (signal.aborted) throw signal.reason
      if (/RuntimeError|crash|memory/i.test(String(e))) { stop(); throw new Error('The video engine ran out of memory. Try a shorter clip or a lower resolution.') }
      throw e
    } finally {
      signal.removeEventListener('abort', stop)
      if (engine === ff) {
        ff.off('log', onLog)
        ff.off('progress', onProgress)
        await ff.deleteFile(input).catch(() => {})
      }
    }
  })
}

async function take(ff: FFmpeg, path: string) {
  const bytes = (await ff.readFile(path).catch(() => new Uint8Array())) as Uint8Array
  await ff.deleteFile(path).catch(() => {})
  if (!bytes.length) throw new Error('The converted file came out empty. The source may be damaged.')
  return bytes
}
