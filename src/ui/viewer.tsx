import type { ComponentChildren, TargetedPointerEvent as PointerEvent } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { useBackCloses } from './back'
import { Icon } from './parts'
import { calm, project, rubber } from './spring'
import { feel } from './store'

const SLOP = 6, HOLD = 350, TWICE = 300
const within = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

interface Pictures { before?: string; after: string; alt: string; page?: boolean; loading: boolean; onCloser: () => void }

/**
 * A picture that zooms by itself, or two with a line between them. Both sides share one zoom and one place, and the line stays
 * where it is on the screen, so the same spot can be compared closely. Two fingers zoom, a double tap goes to the real pixels,
 * and holding shows the whole original.
 */
export function Viewer({ before, after, alt, page, loading, onCloser, onShape, children }: Pictures & { onShape?: (ratio: number) => void; children?: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null)
  const shape = useRef(1)
  // How large, how far from the middle, and where the line is as a part of the width.
  const at = useRef({ s: 1, x: 0, y: 0, cut: 0.5 })
  const touch = useRef({ points: new Map<number, [number, number]>(), base: { s: 1, x: 0, y: 0, line: 0 }, from: [0, 0], apart: 0, doing: '' as '' | 'pinch' | 'pan' | 'cut' | 'hold', path: [] as [number, number, number][], tap: { time: 0, x: 0, y: 0 }, timer: 0, later: 0 })
  const [scale, setScale] = useState(1)
  const [cut, setCut] = useState(50)

  const sizes = () => {
    const el = box.current!, W = el.clientWidth, H = el.clientHeight, pad = page ? 40 : 0
    const w = Math.max(1, Math.min(W - pad, (H - pad) * shape.current)), h = w / shape.current, { s, x, y } = at.current
    const wide = [...el.querySelectorAll('img')].reduce((n, i) => Math.max(n, i.naturalWidth), 1)
    // At `real`, one pixel of the picture is one pixel of the screen.
    const real = wide / (w * devicePixelRatio)
    return { W, H, w, h, real, most: within(real * 4, 4, 40), l: Math.max(0, W / 2 + x - (w * s) / 2), r: Math.min(W, W / 2 + x + (w * s) / 2), t: Math.max(0, H / 2 + y - (h * s) / 2), b: Math.max(0, H / 2 - y - (h * s) / 2) }
  }
  const line = () => { const { W, l, r } = sizes(); return within(at.current.cut * W, l, r) }

  const draw = (settle = false) => {
    const el = box.current
    if (!el) return
    const { s, x, y } = at.current, { W, l, r, t, b } = sizes(), held = touch.current.doing === 'hold'
    const c = held ? r : line()
    // On a narrow picture the names go beside it instead of on it.
    const narrow = r - l < 170
    el.toggleAttribute('data-settle', settle)
    el.toggleAttribute('data-no-before', !narrow && c - l < 80)
    el.toggleAttribute('data-no-after', held || (!narrow && r - c < 70))
    for (const [k, v] of Object.entries({ s: s, x: `${x}px`, y: `${y}px`, cut: `${c}px`, l: `${narrow ? 0 : l}px`, r: `${narrow ? 0 : W - r}px`, t: `${t}px`, b: `${b}px` })) el.style.setProperty(`--${k}`, String(v))
    // Set here and not with container units, which arrived in Chrome 105.
    const room = page ? 40 : 0
    for (const i of el.querySelectorAll('img')) { const shape = i.naturalWidth / i.naturalHeight || 1, w = Math.min(el.clientWidth - room, (el.clientHeight - room) * shape); i.style.width = `${w}px`; i.style.height = `${w / shape}px` }
    setScale(Math.round(s * 10) / 10)
    if (!held) setCut(Math.round(((c - l) / Math.max(1, r - l)) * 100))
    if (s > 1.2) onCloser()
  }

  /** Brings the picture back inside its limits, on a spring. */
  const settle = () => {
    // A picture can finish loading after its place was left.
    if (!box.current) return
    const a = at.current, { W, H, w, h, most } = sizes()
    a.s = within(a.s, 1, most)
    const mx = Math.max(0, (w * a.s - W) / 2), my = Math.max(0, (h * a.s - H) / 2)
    a.x = within(a.x, -mx, mx)
    a.y = within(a.y, -my, my)
    draw(true)
  }
  /** Zooms so that the spot at (px, py), counted from the middle, stays where it is. */
  const zoom = (s: number, px = 0, py = 0) => {
    const a = at.current, to = within(s, 1, sizes().most)
    a.x = px - ((px - a.x) * to) / a.s
    a.y = py - ((py - a.y) * to) / a.s
    a.s = to
    settle()
  }
  const toggle = (px = 0, py = 0) => zoom(at.current.s > 1.05 ? 1 : within(sizes().real, 2.5, 8), px, py)

  const place = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = box.current!.getBoundingClientRect()
    return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]
  }
  const begin = () => {
    const t = touch.current, p = [...t.points.values()]
    t.base = { ...at.current, line: line() }
    t.from = p.length > 1 ? [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2] : p[0]
    t.apart = p.length > 1 ? Math.max(20, Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1])) : 0
    t.path = []
  }

  const hand = {
    onPointerDown(e: PointerEvent<HTMLDivElement>) {
      const t = touch.current
      if (e.button || (e.target as Element).closest('button') || t.points.size > 1) return
      e.currentTarget.setPointerCapture(e.pointerId)
      // A finger catches the picture while it is still moving.
      const m = new DOMMatrix(getComputedStyle(box.current!.querySelector('img')!).transform)
      Object.assign(at.current, { s: m.a, x: m.e, y: m.f })
      t.points.set(e.pointerId, place(e))
      t.doing = t.points.size > 1 ? 'pinch' : ''
      clearTimeout(t.timer)
      clearTimeout(t.later)
      draw()
      begin()
      if (before && t.points.size === 1) t.timer = window.setTimeout(() => { t.doing = 'hold'; feel('tick'); draw(true) }, HOLD)
    },
    onPointerMove(e: PointerEvent<HTMLDivElement>) {
      const t = touch.current, a = at.current
      if (!t.points.has(e.pointerId) || t.doing === 'hold') return
      t.points.set(e.pointerId, place(e))
      const p = [...t.points.values()], { W, H, w, h, most, l, r } = sizes()
      if (t.doing === 'pinch' && p.length > 1) {
        const s = (t.base.s * Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1])) / t.apart
        a.s = s < 1 ? 1 - rubber(1 - s, 1) * 0.5 : s > most ? most + rubber(s - most, most) * 0.3 : s
        a.x = (p[0][0] + p[1][0]) / 2 - ((t.from[0] - t.base.x) * a.s) / t.base.s
        a.y = (p[0][1] + p[1][1]) / 2 - ((t.from[1] - t.base.y) * a.s) / t.base.s
        return draw()
      }
      const dx = p[0][0] - t.from[0], dy = p[0][1] - t.from[1]
      if (!t.doing) {
        if (Math.hypot(dx, dy) < SLOP) return
        clearTimeout(t.timer)
        // At full view the whole picture moves the line. Closer in, only the line itself does, and the rest moves the picture.
        t.doing = before && (a.s < 1.05 || Math.abs(t.from[0] + W / 2 - t.base.line) < 28) ? 'cut' : 'pan'
      }
      if (t.doing === 'cut') a.cut = within(t.base.line + dx, l, r) / W
      else {
        const give = (to: number, limit: number, size: number) => (Math.abs(to) <= limit ? to : Math.sign(to) * (limit + rubber(Math.abs(to) - limit, size)))
        a.x = give(t.base.x + dx, Math.max(0, (w * a.s - W) / 2), W)
        a.y = give(t.base.y + dy, Math.max(0, (h * a.s - H) / 2), H)
        t.path.push([e.timeStamp, a.x, a.y])
      }
      draw()
    },
    onPointerUp(e: PointerEvent<HTMLDivElement>) {
      const t = touch.current, a = at.current
      if (!t.points.delete(e.pointerId)) return
      clearTimeout(t.timer)
      const did = t.doing
      // One finger stays after a pinch: it goes on moving the picture.
      if (t.points.size) { t.doing = 'pan'; return begin() }
      t.doing = ''
      if (!did && e.type === 'pointerup') {
        const [x, y] = place(e), last = t.tap
        t.tap = { time: e.timeStamp, x, y }
        if (e.timeStamp - last.time < TWICE && Math.hypot(x - last.x, y - last.y) < 30) { t.tap.time = 0; return toggle(x, y) }
        // Moves the line without dragging. It waits, because a second tap means zoom.
        if (before) t.later = window.setTimeout(() => { a.cut = (x + sizes().W / 2) / sizes().W; draw(true) }, TWICE)
        return
      }
      const first = t.path.find(([time]) => e.timeStamp - time < 100)
      if (did === 'pan' && first && e.timeStamp > first[0]) {
        const per = 1000 / (e.timeStamp - first[0])
        a.x += project((a.x - first[1]) * per) * 0.4
        a.y += project((a.y - first[2]) * per) * 0.4
      }
      settle()
    },
    onPointerCancel(e: PointerEvent<HTMLDivElement>) { hand.onPointerUp(e) },
    onContextMenu(e: { preventDefault: () => void }) { e.preventDefault() },
    onKeyDown(e: KeyboardEvent) {
      const a = at.current, step = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] }[e.key]
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === '+' || e.key === '=') zoom(a.s * 1.5)
      else if (e.key === '-') zoom(a.s / 1.5)
      else if (e.key === '0') zoom(1)
      else if (step && a.s > 1 && (e.shiftKey || !before)) { a.x += step[0]; a.y += step[1]; settle() }
      else return
      e.preventDefault()
    },
  }

  useLayoutEffect(() => {
    const el = box.current!
    const watch = new ResizeObserver(() => { settle(); el.removeAttribute('data-settle') })
    watch.observe(el)
    // A trackpad pinch arrives as a wheel with Ctrl. A passive listener can't stop the page from zooming too.
    const wheel = (e: WheelEvent) => {
      const a = at.current
      if (e.ctrlKey) zoom(a.s * Math.exp(-e.deltaY / 100), ...place(e))
      else if (a.s > 1) { a.x -= e.deltaX; a.y -= e.deltaY; settle() }
      else return
      e.preventDefault()
      el.removeAttribute('data-settle')
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => { watch.disconnect(); el.removeEventListener('wheel', wheel); clearTimeout(touch.current.timer); clearTimeout(touch.current.later) }
  }, [])

  const picture = (src: string, name: string, main = false) => (
    <img src={src} alt={name} draggable={false} onLoad={(e) => {
      const { naturalWidth: w, naturalHeight: h } = e.currentTarget, ratio = w && h ? w / h : 1
      if (main) { shape.current = ratio; onShape?.(ratio) }
      settle()
      box.current?.removeAttribute('data-settle')
    }} onError={() => main && onShape?.(4 / 3)} />
  )
  return (
    <div className="compare" ref={box} data-page={page || undefined} data-zoomed={scale > 1 || undefined} {...hand}>
      {picture(after, alt, true)}
      {before && <>
        <div className="compare-before">{picture(before, 'Before converting')}</div>
        <span className="compare-tag" aria-hidden="true">Before</span><span className="compare-tag compare-tag-after" aria-hidden="true">After</span>
        <span className="compare-line" aria-hidden="true"><i><Icon name="convert" size={18} /></i></span>
        <input type="range" min={0} max={100} value={cut} onInput={(e) => { const { W, l, r } = sizes(); at.current.cut = (l + ((r - l) * Number(e.currentTarget.value)) / 100) / W; draw() }} aria-label="Compare before and after" />
      </>}
      <div className="compare-tools">
        <button type="button" onClick={() => toggle()} aria-label={`${scale}×, ${scale > 1 ? 'show the whole picture' : 'zoom in'}`}><span>{loading ? 'Loading detail' : `${scale}×`}</span></button>
        {children}
      </div>
    </div>
  )
}

/** The same picture on the whole screen. It grows out of the small one and goes back into it. */
export function FullScreen({ from, onClose, ...pictures }: Pictures & { from: HTMLElement; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const run = (out: boolean) => {
    const el = dialog.current!, small = from.getBoundingClientRect(), big = el.getBoundingClientRect(), inner = el.querySelector('.compare')!
    const k = Math.max(small.width / big.width, small.height / big.height)
    const there = { transform: `translate(${small.left + small.width / 2 - big.width / 2}px, ${small.top + small.height / 2 - big.height / 2}px) scale(${k})` }
    const curve = getComputedStyle(document.documentElement).getPropertyValue('--smooth-curve'), time = calm() ? 0 : out ? 300 : 500
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: time / 2, delay: out ? time / 2 : 0, fill: 'both', direction: out ? 'reverse' : 'normal' })
    return inner.animate(out ? [{ transform: 'none' }, there] : [there, { transform: 'none' }], { duration: time, easing: curve || 'ease-out', fill: out ? 'forwards' : 'none' })
  }
  const close = () => { run(true).onfinish = () => dialog.current?.close() }
  useLayoutEffect(() => { dialog.current!.showModal(); run(false) }, [])
  useBackCloses()
  useEffect(() => {
    // The bars of the phone follow this color, and here the screen is always dark.
    const bar = document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!, was = bar.content
    bar.content = '#070c0b'
    return () => { bar.content = was }
  }, [])
  return (
    <dialog ref={dialog} className="full" aria-label="Preview on the whole screen" onClose={(e) => { e.stopPropagation(); onClose() }} onCancel={(e) => { e.preventDefault(); e.stopPropagation(); close() }}>
      <Viewer {...pictures}><button type="button" onClick={close} aria-label="Close the whole screen"><span><Icon name="close" /></span></button></Viewer>
    </dialog>
  )
}
