import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { calm } from './spring'

/** True from the width where the settings get a place of their own beside the files. */
export function useWide() {
  const query = matchMedia('(min-width: 735px)')
  const [wide, setWide] = useState(query.matches)
  useEffect(() => {
    const see = () => setWide(query.matches)
    query.addEventListener('change', see)
    return () => query.removeEventListener('change', see)
  }, [])
  return wide
}

export type IconName = keyof typeof ICONS
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <svg className={`icon icon-${name}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ICONS[name]}</svg>
}
const ICONS = {
  play: <path d="M8 5.5v13l10.5-6.5Z" fill="currentColor" />,
  pause: <path d="M8.5 6v12M15.5 6v12" stroke-width="3.4" />,
  plus: <path d="M12 5v14M5 12h14" />,
  down: <path d="M12 4v12M7 11l5 5 5-5M5 20h14" />,
  chevron: <path d="m7 10 5 5 5-5" />,
  next: <path d="m10 7 5 5-5 5" />,
  back: <path d="m14 7-5 5 5 5" />,
  alert: <><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5M12 16h.01" /></>,
  heart: <path d="M12 20.3 4.3 12.7a4.9 4.9 0 0 1 6.9-6.9l.8.8.8-.8a4.9 4.9 0 0 1 6.9 6.9Z" />,
  sliders: <><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.5" /><circle cx="8" cy="17" r="2.5" /></>,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  expand: <path d="M14 4h6v6M20 4l-6.5 6.5M10 20H4v-6M4 20l6.5-6.5" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  grip: <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="2.6" />,
  share: <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" /></>,
  gear: <><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" /><circle cx="12" cy="12" r="3" /></>,
  lock: <><rect x="5" y="11" width="14" height="9.5" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  eraser: <path d="m7 21-4.3-4.3a2.4 2.4 0 0 1 0-3.4l9.6-9.6a2.4 2.4 0 0 1 3.4 0l5.6 5.6a2.4 2.4 0 0 1 0 3.4L13 21M22 21H7M5 11l9 9" />,
  convert: <path d="M4 9h13l-4-4M20 15H7l4 4" />,
}

/** The pill behind the chosen one slides to the next choice. `on` finds the chosen one; without it the pill is gone. */
export function usePill<T extends HTMLElement>(on: string) {
  const box = useRef<T>(null), pill = useRef<HTMLSpanElement>(null)
  const place = () => {
    const to = box.current?.querySelector<HTMLElement>(on), el = pill.current
    if (!el) return
    el.hidden = !to
    if (to) Object.assign(el.style, { width: `${to.offsetWidth}px`, height: `${to.offsetHeight}px`, transform: `translate(${to.offsetLeft}px, ${to.offsetTop}px)` })
  }
  useLayoutEffect(place)
  useEffect(() => {
    const watch = new ResizeObserver(place)
    watch.observe(box.current!)
    const ready = requestAnimationFrame(() => box.current?.setAttribute('data-ready', ''))
    return () => { watch.disconnect(); cancelAnimationFrame(ready) }
  }, [])
  return { box, pill }
}

/** A row of choices with one highlight that glides to the chosen one. */
export function Tabs<T extends string>({ items, value, onChange, label, }: {
  items: [T, ComponentChildren][]; value: T; onChange: (v: T) => void; label: string
}) {
  const { box, pill } = usePill<HTMLDivElement>('[data-on]')
  // A choice half out of sight comes to the middle.
  useEffect(() => {
    const on = box.current?.querySelector<HTMLElement>('[data-on]'), view = box.current?.parentElement
    if (on && view && view.scrollWidth > view.clientWidth) view.scrollTo({ left: on.offsetLeft + on.offsetWidth / 2 - view.clientWidth / 2, behavior: calm() ? 'instant' : 'smooth' })
  }, [value])
  const go = (e: KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const next = (i + d + items.length) % items.length
    onChange(items[next][0])
    box.current?.querySelectorAll<HTMLElement>('button')[next].focus()
  }
  return (
    <div className="tabs" role="radiogroup" aria-label={label} ref={box}>
      <span className="tabs-pill" ref={pill} aria-hidden="true" />
      {items.map(([id, text], i) => (
        <button key={id} type="button" role="radio" data-on={value === id || undefined} tabIndex={value === id ? 0 : -1}
          aria-checked={value === id} onClick={() => onChange(id)} onKeyDown={(e) => go(e, i)}>{text}</button>
      ))}
    </div>
  )
}

export type Theme = 'auto' | 'light' | 'dark'
export const savedTheme = (): Theme => { try { return (localStorage.getItem('theme-mode') as Theme | null) ?? 'auto' } catch { return 'auto' } }
const night = matchMedia('(prefers-color-scheme: dark)')
let phoneDark = night.matches
/** The phone turned dark or light. Called by the Android app too, whose web view may not notice. */
export function phoneTheme(dark: boolean) {
  phoneDark = dark
  if (savedTheme() === 'auto' && dark !== (document.documentElement.dataset.theme === 'dark')) showTheme(dark)
}
function showTheme(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#070c0b' : '#f2f7f5')
}
export function chooseTheme(theme: Theme) {
  try { if (theme === 'auto') localStorage.removeItem('theme-mode'); else localStorage.setItem('theme-mode', theme) } catch { /* private window */ }
  const dark = theme === 'dark' || (theme === 'auto' && phoneDark)
  if (dark !== (document.documentElement.dataset.theme === 'dark')) showTheme(dark)
}
night.addEventListener('change', () => phoneTheme(night.matches))
