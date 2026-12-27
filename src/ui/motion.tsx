import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { calm } from './liquid'
import { isApp } from './store'

const finePointer = () => matchMedia('(hover: hover) and (pointer: fine)').matches

/** Leans a button toward the pointer as it comes near. */
export function useMagnet(ref: RefObject<HTMLElement | null>, reach = 60) {
  useEffect(() => {
    const el = ref.current
    if (!el || calm() || !finePointer()) return
    let frame = 0
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect()
        const x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2)
        const away = Math.hypot(Math.max(0, Math.abs(x) - r.width / 2), Math.max(0, Math.abs(y) - r.height / 2))
        const pull = Math.max(0, 1 - away / reach)
        el.style.translate = pull ? `${(x * 0.16 * pull).toFixed(1)}px ${(y * 0.24 * pull).toFixed(1)}px` : ''
      })
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => { window.removeEventListener('pointermove', move); cancelAnimationFrame(frame); el.style.translate = '' }
  }, [ref, reach])
}

export function Icon({ name, size = 18 }: { name: keyof typeof ICONS; size?: number }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>
}
const ICONS = {
  play: <path d="M8 5.5v13l10.5-6.5Z" fill="currentColor" />,
  pause: <path d="M8.5 6v12M15.5 6v12" strokeWidth="3.4" />,
  plus: <path d="M12 5v14M5 12h14" />,
  down: <path d="M12 4v12M7 11l5 5 5-5M5 20h14" />,
  chevron: <path d="m7 10 5 5 5-5" />,
  sliders: <><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.5" /><circle cx="8" cy="17" r="2.5" /></>,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  expand: <path d="M14 4h6v6M20 4l-6.5 6.5M10 20H4v-6M4 20l6.5-6.5" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  grip: <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth="2.6" />,
  back: <path d="M19.5 12h-15M11 5.5 4.5 12l6.5 6.5" />,
  share: <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" /></>,
  files: <><path d="M15 2h-4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8Z" /><path d="M15 2v5a1 1 0 0 0 1 1h5M5 7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 1.7-1" /></>,
  gear: <><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" /><circle cx="12" cy="12" r="3" /></>,
  arrow: <path d="M4 12h15M13 6l6 6-6 6" />,
  lock: <><rect x="5" y="11" width="14" height="9.5" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  eraser: <path d="m7 21-4.3-4.3a2.4 2.4 0 0 1 0-3.4l9.6-9.6a2.4 2.4 0 0 1 3.4 0l5.6 5.6a2.4 2.4 0 0 1 0 3.4L13 21M22 21H7M5 11l9 9" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3.4" />,
  retry: <path d="M20 12a8 8 0 1 1-2.5-5.8M20 4v4.5h-4.5" />,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></>,
  convert: <path d="M4 9h13l-4-4M20 15H7l4 4" />,
  github: <path d="M9 19c-4.5 1.4-4.5-2.3-6.3-2.8M15.3 21v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.7-1.4 5.7-6.2a4.8 4.8 0 0 0-1.3-3.3 4.5 4.5 0 0 0-.1-3.3s-1.1-.3-3.5 1.3a12 12 0 0 0-6.3 0C6.9 2.4 5.8 2.7 5.8 2.7a4.5 4.5 0 0 0-.1 3.3 4.8 4.8 0 0 0-1.3 3.3c0 4.8 2.9 5.9 5.7 6.2-.6.6-.6 1.2-.5 2V21" />,
}

/** A row of choices with one highlight that glides to the chosen one. */
export function Tabs<T extends string>({ items, value, onChange, label, role = 'radiogroup' }: {
  items: [T, ReactNode][]; value: T; onChange: (v: T) => void; label: string; role?: 'radiogroup' | 'tablist'
}) {
  const box = useRef<HTMLDivElement>(null)
  const pill = useRef<HTMLSpanElement>(null)
  const place = () => {
    const on = box.current?.querySelector<HTMLElement>('[data-on]')
    if (!on || !pill.current) return
    pill.current.style.width = `${on.offsetWidth}px`
    pill.current.style.height = `${on.offsetHeight}px`
    pill.current.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`
  }
  useLayoutEffect(place)
  // A choice half out of sight comes to the middle.
  useEffect(() => {
    const on = box.current?.querySelector<HTMLElement>('[data-on]'), view = box.current?.parentElement
    if (on && view && view.scrollWidth > view.clientWidth) view.scrollTo({ left: on.offsetLeft + on.offsetWidth / 2 - view.clientWidth / 2, behavior: calm() ? 'instant' : 'smooth' })
  }, [value])
  useEffect(() => {
    const watch = new ResizeObserver(place)
    watch.observe(box.current!)
    const ready = requestAnimationFrame(() => box.current?.setAttribute('data-ready', ''))
    return () => { watch.disconnect(); cancelAnimationFrame(ready) }
  }, [])
  const tab = role === 'tablist'
  const go = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const next = (i + d + items.length) % items.length
    onChange(items[next][0])
    box.current?.querySelectorAll<HTMLElement>('button')[next].focus()
  }
  return (
    <div className="tabs" role={role} aria-label={label} ref={box}>
      <span className="tabs-pill" ref={pill} aria-hidden="true" />
      {items.map(([id, text], i) => (
        <button key={id} type="button" role={tab ? 'tab' : 'radio'} data-on={value === id || undefined} tabIndex={value === id ? 0 : -1}
          {...(tab ? { 'aria-selected': value === id } : { 'aria-checked': value === id })} onClick={() => onChange(id)} onKeyDown={(e) => go(e, i)}>{text}</button>
      ))}
    </div>
  )
}

/** A heart that fills like a glass. */
export function Heart({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button type="button" className="heart" aria-pressed={on} aria-label={label} onClick={(e) => { e.stopPropagation(); onChange(!on) }}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <g clipPath="url(#heart)"><path className="heart-wave" d="M-24 4 q3 -2.5 6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 V30 H-24 Z" /></g>
        <path className="heart-line" d="M12 20.3 4.3 12.7a4.9 4.9 0 0 1 6.9-6.9l.8.8.8-.8a4.9 4.9 0 0 1 6.9 6.9Z" />
      </svg>
    </button>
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
/** Shows a theme, blending from the old one. `then` runs together with the change. */
export function showTheme(dark: boolean, then = () => {}) {
  const apply = () => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bar').trim())
    then()
  }
  if (document.startViewTransition) document.startViewTransition(apply)
  else apply()
}
export function chooseTheme(theme: Theme) {
  try { if (theme === 'auto') localStorage.removeItem('theme-mode'); else localStorage.setItem('theme-mode', theme) } catch { /* private window */ }
  const dark = theme === 'dark' || (theme === 'auto' && phoneDark)
  if (dark !== (document.documentElement.dataset.theme === 'dark')) showTheme(dark)
}
if (isApp) night.addEventListener('change', () => phoneTheme(night.matches))

export function ThemeButton() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  const flip = () => {
    const next = !dark
    try { localStorage.setItem('theme-mode', next ? 'dark' : 'light') } catch { /* private window */ }
    showTheme(next, () => setDark(next))
  }
  return (
    <button type="button" className="icon-button" onClick={flip} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>
      <svg className="theme-icon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
        <mask id="moon"><rect width="24" height="24" fill="#fff" /><circle className="theme-cut" cx="24" cy="4" r="7" fill="#000" /></mask>
        <g mask="url(#moon)"><circle className="theme-core" cx="12" cy="12" r="4.5" fill="currentColor" /></g>
        <g className="theme-rays" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          {[0, 45, 90, 135, 180, 225, 270, 315].map((d) => <line key={d} x1="12" y1="2.5" x2="12" y2="4.5" transform={`rotate(${d} 12 12)`} />)}
        </g>
      </svg>
    </button>
  )
}
