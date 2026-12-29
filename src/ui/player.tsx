import type { RefObject } from 'preact'
import { useState } from 'preact/hooks'
import type { Family } from '../formats'
import { FileIcon } from './file-icon'
import { Icon } from './parts'
import { isApp } from './store'

const time = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

/** Plays a sound or video. A browser tab keeps the browser's own buttons, which add volume and full screen. */
export function Player({ src, family, ext, media, onError }: { src: string; family: Family; ext: string; media: RefObject<HTMLMediaElement | null>; onError: () => void }) {
  const [playing, setPlaying] = useState(false)
  const [at, setAt] = useState(0)
  const [length, setLength] = useState(0)
  const video = family === 'video'
  const flip = () => { const m = media.current!; if (m.paused) m.play().catch(onError); else m.pause() }
  const all = {
    src, onError, controls: !isApp, playsInline: true, controlslist: 'nodownload',
    onPlay: () => setPlaying(true), onPause: () => setPlaying(false),
    onTimeUpdate: (e: { currentTarget: HTMLMediaElement }) => setAt(e.currentTarget.currentTime),
    onDurationChange: (e: { currentTarget: HTMLMediaElement }) => setLength(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0),
  }
  const element = video
    ? <video {...all} ref={media as RefObject<HTMLVideoElement>} onClick={isApp ? flip : undefined} />
    : <audio {...all} ref={media as RefObject<HTMLAudioElement>} />
  if (!isApp) return video ? element : <div className="player"><FileIcon family={family} ext={ext} />{element}</div>
  return (
    <div className="player">
      {element}
      {!video && <FileIcon family={family} ext={ext} />}
      <div className="player-bar">
        <button type="button" className="player-button" aria-label={playing ? 'Pause' : 'Play'} onClick={flip}><Icon name={playing ? 'pause' : 'play'} size={20} /></button>
        <input type="range" min={0} max={length || 1} step={0.01} value={Math.min(at, length || 1)} aria-label="Position" aria-valuetext={`${time(at)} of ${time(length)}`}
          onInput={(e) => { const t = Number(e.currentTarget.value); setAt(t); media.current!.currentTime = t }}
          ref={(el) => { el?.style.setProperty('--at', `${length ? (at / length) * 100 : 0}%`) }} />
        <span>{time(at)} / {time(length)}</span>
      </div>
    </div>
  )
}
