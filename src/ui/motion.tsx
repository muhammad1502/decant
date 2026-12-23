import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode, type RefObject } from 'react'
import { calm } from './liquid'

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
  plus: <path d="M12 5v14M5 12h14" />,
  down: <path d="M12 4v12M7 11l5 5 5-5M5 20h14" />,
  chevron: <path d="m7 10 5 5 5-5" />,
  sliders: <><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.5" /><circle cx="8" cy="17" r="2.5" /></>,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  grip: <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth="2.6" />,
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

/** Fills while held and acts when full, so clearing everything takes intent. */
export function HoldButton({ onDone, children, ...rest }: { onDone: () => void; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const [holding, setHolding] = useState(false)
  const timer = useRef(0)
  const start = () => { if (timer.current) return; setHolding(true); timer.current = window.setTimeout(() => { stop(); onDone() }, 900) }
  const stop = () => { clearTimeout(timer.current); timer.current = 0; setHolding(false) }
  useEffect(() => stop, [])
  return (
    <button type="button" className="hold" data-holding={holding || undefined} onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); start() } }} onKeyUp={stop} onBlur={stop}
      onContextMenu={(e) => e.preventDefault()} {...rest}>
      <span className="hold-fill" aria-hidden="true" /><span className="hold-text">{children}</span>
    </button>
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

export function ThemeButton() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  const flip = () => {
    const next = !dark
    const apply = () => {
      document.documentElement.dataset.theme = next ? 'dark' : 'light'
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', next ? '#0e1513' : '#f8fbfa')
      setDark(next)
    }
    try { localStorage.setItem('theme-mode', next ? 'dark' : 'light') } catch { /* private window */ }
    if (document.startViewTransition) document.startViewTransition(apply)
    else apply()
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
