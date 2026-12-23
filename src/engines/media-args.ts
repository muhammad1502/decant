import type { Format } from '../formats'
import type { Settings } from '../settings'

export interface Probe { duration: number; width: number; height: number; fps: number; hasVideo: boolean; hasAudio: boolean; subtitles: number; sampleRate: number; channels: number; cover: boolean; bitrate: number }

const VIDEO_ENCODERS: Record<string, string> = {
  h264: 'libx264', vp9: 'libvpx-vp9', vp8: 'libvpx', mpeg4: 'mpeg4', mpeg2: 'mpeg2video', mpeg1: 'mpeg1video', prores: 'prores_ks', mjpeg: 'mjpeg', ffv1: 'ffv1', wmv2: 'wmv2', wmv1: 'wmv1', flv1: 'flv', theora: 'libtheora',
}
const AUDIO_ENCODERS: Record<string, string> = { aac: 'aac', mp3: 'libmp3lame', ac3: 'ac3', alac: 'alac', pcm: 'pcm_s16le', opus: 'libopus', vorbis: 'libvorbis', flac: 'flac', wmav2: 'wmav2', mp2: 'mp2' }
const AUDIO_FILES: Record<string, string> = {
  mp3: 'libmp3lame', m4a: 'aac', m4r: 'aac', aac: 'aac', mka: 'aac', ogg: 'libvorbis', opus: 'libopus', wma: 'wmav2', ac3: 'ac3', eac3: 'eac3', mp2: 'mp2',
  wav: 'pcm_s16le', w64: 'pcm_s16le', caf: 'pcm_s16le', voc: 'pcm_s16le', aiff: 'pcm_s16be', au: 'pcm_s16be', flac: 'flac', alac: 'alac', wv: 'wavpack', tta: 'tta',
}
const DEEP: Record<string, string> = { wav: 'pcm_s24le', w64: 'pcm_s24le', caf: 'pcm_s24le', aiff: 'pcm_s24be' }
const ASPECTS: Record<string, string> = { '16:9': '16/9', '9:16': '9/16', '1:1': '1', '4:5': '4/5', '4:3': '4/3' }
const MPEG_RATES = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60]
const COMPRESSED = new Set(['libmp3lame', 'aac', 'libvorbis', 'libopus', 'wmav2', 'ac3', 'eac3', 'mp2'])

/** Length of the finished clip in seconds. */
export function outputLength(s: Settings, p: Probe) {
  const end = s.end > 0 ? Math.min(s.end, p.duration || s.end) : p.duration
  const length = Math.max(0, end - s.start)
  if (s.end > 0 && s.end <= s.start) throw new Error('The clip ends before it starts. Move the end time later.')
  if (p.duration && s.start >= p.duration) throw new Error('The clip starts after the file has finished. Move the start time earlier.')
  return length / (s.speed || 1)
}

function pictureFilters(s: Settings, height: number): string[] {
  const f: string[] = []
  if (s.deinterlace) f.push('yadif')
  if (s.denoise) f.push('hqdn3d')
  const a = ASPECTS[s.crop]
  if (a) f.push(`crop=w='min(iw,ih*${a})':h='min(ih,iw/(${a}))'`)
  if (s.rotate === '90') f.push('transpose=1')
  if (s.rotate === '180') f.push('hflip,vflip')
  if (s.rotate === '270') f.push('transpose=2')
  if (s.flipH) f.push('hflip')
  if (height) f.push(`scale=-2:${height}:flags=lanczos`)
  if (s.most) f.push(`scale=-2:'min(ih,${s.most})':flags=lanczos`)
  if (s.speed && s.speed !== 1) f.push(`setpts=PTS/${s.speed}`)
  if (Number(s.fps)) f.push(`fps=${s.fps}`)
  return f
}

function soundFilters(s: Settings, length: number): string[] {
  const f: string[] = []
  if (s.trimSilence) f.push('silenceremove=start_periods=1:start_threshold=-50dB')
  for (let v = s.speed || 1; Math.abs(v - 1) > 0.001;) { const step = Math.min(2, Math.max(0.5, v)); f.push(`atempo=${step}`); v /= step }
  if (s.bass) f.push(`bass=g=${s.bass}`)
  if (s.treble) f.push(`treble=g=${s.treble}`)
  if (s.volume !== 100) f.push(`volume=${s.volume / 100}`)
  if (s.normalize) f.push('loudnorm=I=-14:TP=-1.5:LRA=11')
  return [...f, ...fades('afade', s, length)]
}

const fades = (name: string, s: Settings, length: number) => [
  ...(s.fadeIn ? [`${name}=t=in:d=${s.fadeIn}`] : []),
  ...(s.fadeOut && length ? [`${name}=t=out:st=${Math.max(0, length - s.fadeOut).toFixed(3)}:d=${s.fadeOut}`] : []),
]

function videoQuality(encoder: string, s: Settings): string[] {
  const q = s.quality / 100
  const pace = { fast: 0, balanced: 1, small: 2 }[s.pace as string] ?? 0
  const speed = encoder === 'libx264' ? ['-preset', ['ultrafast', 'veryfast', 'medium'][pace]]
    : encoder.startsWith('libvpx') ? ['-deadline', pace === 0 ? 'realtime' : 'good', '-cpu-used', String([8, 4, 2][pace]), ...(encoder === 'libvpx-vp9' ? ['-row-mt', '1'] : [])] : []
  // These two stop at the asked quality, so an easy film can come out well under its limit.
  const cap = encoder === 'libx264' ? ['-crf', '20'] : encoder.startsWith('libvpx') ? ['-crf', '24'] : []
  if (s.kbps) return [...cap, ...(encoder === 'libx264' ? [] : ['-b:v', `${s.kbps}k`]), '-maxrate', `${s.kbps}k`, '-bufsize', `${s.kbps}k`, ...speed]
  if (encoder === 'libx264') return ['-crf', String(Math.round(45 - 30 * q)), ...speed]
  if (encoder.startsWith('libvpx')) return ['-crf', String(Math.round(60 - 40 * q)), '-b:v', encoder === 'libvpx' ? '8M' : '0', ...speed]
  if (encoder === 'libtheora') return ['-q:v', String(Math.round(q * 10))]
  if (encoder === 'ffv1') return ['-level', '3']
  if (encoder === 'prores_ks') return ['-profile:v', String(Math.min(3, Math.floor(q * 4)))]
  return ['-q:v', String(Math.max(2, Math.round(31 - 29 * q)))]
}

/** Opus refuses more than 256 kbps a channel. Vorbis refuses many rates outright, but takes any quality step. */
function bitrate(encoder: string, s: Settings, channels: number) {
  if (!COMPRESSED.has(encoder)) return []
  const each = Number(s.audioBitrate) / (channels || 2)
  if (encoder === 'libvorbis') return ['-q:a', String(Math.max(0, Math.min(10, (each - 32) / 16)).toFixed(1))]
  return ['-b:a', `${encoder === 'libopus' ? Math.min(256 * (channels || 2), Number(s.audioBitrate)) : s.audioBitrate}k`]
}

/** FFmpeg's arguments between the input and the output name. */
export function mediaArgs(from: Format, to: Format, s: Settings, p: Probe): { input: string[]; output: string[]; ext: string; many: boolean } {
  const ext = to.exts[0]
  if (to.engine === 'subs') {
    if (!p.subtitles) throw new Error('This video has no subtitle track inside it. Subtitles drawn into the picture can’t be extracted.')
    if (s.track > p.subtitles) throw new Error(`This video has ${p.subtitles} subtitle ${p.subtitles === 1 ? 'track' : 'tracks'}, so track ${s.track} does not exist.`)
    return { input: [], output: ['-map', `0:s:${s.track - 1}`, '-f', to.writer], ext, many: false }
  }
  const length = outputLength(s, p)
  const input = [...(s.start ? ['-ss', String(s.start)] : []), ...(s.end ? ['-t', String(Math.max(0.01, s.end - s.start))] : [])]
  const meta = s.stripMeta ? ['-map_metadata', '-1', '-map_chapters', '-1'] : ['-map_metadata', '0']

  if (to.family === 'image') {
    if (!p.hasVideo) throw new Error('This file has no picture in it.')
    const f = pictureFilters(s, Number(s.height))
    if (to.id === 'jpg' || to.id === 'png') {
      const quality = to.id === 'jpg' ? ['-q:v', String(Math.max(2, Math.round(31 - 29 * (s.quality / 100)))), '-pix_fmt', 'yuvj420p'] : []
      if (s.grab === 'every') return { input: [], output: ['-an', '-vf', [`select='isnan(prev_selected_t)+gte(t-prev_selected_t,${s.interval})'`, ...f].join(','), '-fps_mode', 'vfr', ...quality, '-f', 'image2'], ext, many: true }
      if (p.duration && s.at >= p.duration) throw new Error('That frame is past the end of the video. Pick an earlier time.')
      return { input: s.at ? ['-ss', String(s.at)] : [], output: ['-an', ...(f.length ? ['-vf', f.join(',')] : []), '-frames:v', '1', ...quality, '-f', 'image2', '-update', '1'], ext, many: false }
    }
    if (s.reverse) f.push('reverse')
    if (to.id === 'gif') {
      const graph = `[0:v:0]${[...f, 'split'].join(',')}[a][b];[a]palettegen=max_colors=${Number(s.colors) || 256}[p];[b][p]paletteuse=dither=${s.ditherKind}`
      return { input, output: ['-filter_complex', graph, '-loop', s.loop ? '0' : '-1', '-f', 'gif'], ext, many: false }
    }
    const vf = f.length ? ['-vf', f.join(',')] : []
    if (to.id === 'webp') return { input, output: ['-an', ...vf, '-c:v', 'libwebp_anim', '-quality', String(s.quality), '-loop', s.loop ? '0' : '1', '-f', 'webp'], ext, many: false }
    return { input, output: ['-an', ...vf, '-c:v', 'apng', '-plays', s.loop ? '0' : '1', '-f', 'apng'], ext, many: false }
  }

  if (to.family === 'audio') {
    if (!p.hasAudio) throw new Error('This file has no sound in it.')
    let encoder = AUDIO_FILES[to.id]
    if (s.bits === '24') encoder = DEEP[to.id] ?? encoder
    const af = [...soundFilters(s, length), ...(encoder === 'wavpack' ? ['asetnsamples=4096:p=0'] : [])]
    const cover = s.keepCover && p.cover && from.family === 'audio'
    let rate = Number(s.sampleRate)
    if (encoder === 'libopus') rate = 48000
    else if (!rate && (s.normalize || ((encoder === 'libmp3lame' || encoder === 'mp2' || encoder === 'ac3' || encoder === 'eac3' || encoder === 'wmav2') && p.sampleRate > 48000))) rate = 48000
    else if (!rate && ['ac3', 'eac3', 'mp2'].includes(encoder) && p.sampleRate < 32000) rate = 44100
    return {
      input, ext, many: false,
      output: [
        '-map', '0:a:0', ...(cover ? ['-map', '0:v:0', '-c:v', 'copy', '-disposition:v:0', 'attached_pic'] : ['-vn']), ...meta, '-c:a', encoder,
        ...bitrate(encoder, s, Number(s.channels) || p.channels),
        ...(s.bits === '24' && ['flac', 'alac', 'wavpack'].includes(encoder) ? ['-sample_fmt', encoder === 'flac' ? 's32' : 's32p', ...(encoder === 'flac' ? ['-bits_per_raw_sample', '24'] : [])] : []),
        ...(rate ? ['-ar', String(rate)] : []),
        // Naming the channel count also names the layout, which some files leave out and encoders insist on.
        ...(Number(s.channels) || p.channels ? ['-ac', String(Number(s.channels) || (['wmav2', 'mp2', 'libmp3lame'].includes(encoder) ? Math.min(2, p.channels) : p.channels))] : []),
        ...(af.length ? ['-af', af.join(',')] : []), ...(to.id === 'm4r' && length > 40 ? ['-t', '40'] : []), '-f', to.writer,
      ],
    }
  }

  if (!p.hasVideo) throw new Error('This file has no picture in it.')
  const copy = s.videoCodec === 'copy'
  const encoder = VIDEO_ENCODERS[s.videoCodec]
  const vf = copy ? [] : pictureFilters(s, Number(s.height))
  const rates: string[] = []
  if (encoder === 'mpeg2video' || encoder === 'mpeg1video') {
    const fps = Number(s.fps) || p.fps
    if (!MPEG_RATES.some((r) => Math.abs(r - fps) < 0.02)) rates.push('-r', '25')
  }
  if (!copy) {
    vf.push(...fades('fade', s, length))
    vf.push("scale='trunc(iw/2)*2':'trunc(ih/2)*2'", `format=${encoder === 'prores_ks' ? 'yuv422p10le' : encoder === 'mjpeg' ? 'yuvj420p' : 'yuv420p'}`)
  }
  const audioCopy = s.audioCodec === 'copy'
  const af = audioCopy ? [] : soundFilters(copy ? { ...s, fadeIn: 0, fadeOut: 0 } : s, length)
  const aenc = AUDIO_ENCODERS[s.audioCodec]
  const audio = s.mute || !p.hasAudio || from.family === 'image' ? ['-an'] : [
    '-c:a', audioCopy ? 'copy' : aenc, ...(audioCopy || !p.channels ? [] : ['-ac', String(['wmav2', 'mp2', 'libmp3lame'].includes(aenc) ? Math.min(2, p.channels) : p.channels)]), ...(audioCopy ? [] : bitrate(aenc, s, p.channels)),
    ...(audioCopy ? [] : aenc === 'libopus' || to.id === 'mxf' || s.normalize ? ['-ar', '48000'] : ['libmp3lame', 'mp2', 'ac3', 'wmav2'].includes(aenc) || to.id === 'flv' ? ['-ar', '44100'] : []),
    ...(af.length ? ['-af', af.join(',')] : []),
  ]
  return {
    input, ext, many: false,
    output: [
      '-map', '0:v:0', '-map', '0:a:0?', ...meta, '-c:v', copy ? 'copy' : encoder, ...(copy ? [] : [...videoQuality(encoder, s), '-vf', vf.join(',')]), ...rates, ...audio,
      ...(s.faststart && ['mp4', 'mov', 'm4v'].includes(to.id) ? ['-movflags', '+faststart'] : []), '-f', to.writer,
    ],
  }
}
