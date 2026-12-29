import { useRef, type PointerEvent, type RefObject } from 'react'
import { calm } from './liquid'

/**
 * Where a spring is at `t` seconds, as the distance still to go. Apple describes a spring by its duration and bounce; with a
 * mass of 1 that is a stiffness of (2π / duration)² and a damping ratio of 1 - bounce (WWDC23, "Animate with springs").
 * `speed` is how fast the thing already moves, so a spring can take over from a finger without a jolt.
 * The curves in app.css come from here too, and test/ui.mjs compares them.
 */
export function springAt(t: number, away: number, speed: number, duration: number, bounce: number) {
  const w = (2 * Math.PI) / duration, z = 1 - bounce
  if (z >= 1) return Math.exp(-w * t) * (away + (speed + w * away) * t)
  const d = w * Math.sqrt(1 - z * z)
  return Math.exp(-z * w * t) * (away * Math.cos(d * t) + ((speed + z * w * away) / d) * Math.sin(d * t))
}

/** Moves an element down or up on a spring. It runs apart from the page's own work, so it stays smooth while a file converts. */
function springTo(el: HTMLElement, from: number, to: number, speed: number, duration: number, bounce: number) {
  const frames: Keyframe[] = []
  let t = 0, left = from - to
  do { frames.push({ transform: `translateY(${to + left}px)` }); t += 1 / 120; left = springAt(t, from - to, speed, duration, bounce) } while (t < 1.5 && (Math.abs(left) > 0.5 || t < 0.1))
  frames.push({ transform: `translateY(${to}px)` })
  el.style.animation = 'none'
  el.style.transform = `translateY(${to}px)`
  return el.animate(frames, { duration: t * 1000 })
}

/**
 * A sheet that grows out of the button that opened it, on wide screens. Returns the way back into it, which can start halfway.
 * The contents fade in once there is room for them.
 */
export function growFrom(el: HTMLElement, opener: Element | null) {
  if (phone() || calm()) return
  const place = () => {
    const from = opener?.isConnected && opener !== document.body ? opener.getBoundingClientRect() : null
    const x = el.offsetLeft, y = el.offsetTop, w = el.offsetWidth, h = el.offsetHeight
    const at = from?.width ? from : { left: x + w / 2 - 40, top: y + h / 2 - 30, width: 80, height: 60 }
    return (away: number) => `translate(${(at.left - x) * away}px, ${(at.top - y) * away}px) scale(${1 + (at.width / w - 1) * away}, ${1 + (at.height / h - 1) * away})`
  }
  const run = (away: (t: number) => number, time: number) => {
    const put = place(), n = Math.round(time * 120)
    const steps = Array.from({ length: n + 1 }, (_, i) => away((time * i) / n))
    el.firstElementChild!.animate(steps.map((a) => ({ opacity: Math.min(1, Math.max(0, (0.65 - a) / 0.45)) })), { duration: time * 1000, fill: 'forwards' })
    return el.animate(steps.map((a) => ({ transform: put(a) })), { duration: time * 1000, fill: 'forwards' })
  }
  const opened = performance.now()
  const open = (t: number) => (t >= 0.9 ? 0 : springAt(t, 1, 0, 0.55, 0.12))
  el.style.animation = 'none'
  el.style.transformOrigin = '0 0'
  run(open, 0.9)
  return (done: () => void) => {
    const still = open((performance.now() - opened) / 1000)
    run((t) => (t >= 0.4 ? 1 : 1 + springAt(t, still - 1, 0, 0.3, 0)), 0.4).onfinish = done
  }
}

/** How far a thing gives when pulled past its end, as UIScrollView does it. */
export const rubber = (x: number, size: number) => (1 - 1 / ((x * 0.55) / size + 1)) * size
/** Where a flick would come to rest, with the slowing of a scrolling list on iOS (0.998 a millisecond). */
export const project = (speed: number) => (speed / 1000) * (0.998 / (1 - 0.998))

const SLOP = 6
const phone = () => matchMedia('(max-width: 734px)').matches
const now = (el: HTMLElement) => new DOMMatrix(getComputedStyle(el).transform).f

/**
 * A bottom sheet that belongs to the finger: it can be caught while it moves, follows one to one, resists being pulled up, and
 * leaves or returns with the speed it was let go at. `leave` closes it the same way without a finger. Only on phones.
 */
export function useBottomSheet(sheet: RefObject<HTMLElement | null>, onGone: () => void) {
  const grip = useRef<{ from: number; path: [number, number][]; moved: boolean } | null>(null)
  const gone = useRef(false)

  const leave = (speed = 0, back?: (done: () => void) => void) => {
    const el = sheet.current
    if (!el || gone.current) return
    gone.current = true
    el.dataset.closing = ''
    if (calm()) return onGone()
    if (!phone()) { if (back) back(onGone); else setTimeout(onGone, 160); return }
    const at = now(el)
    el.getAnimations().forEach((a) => a.cancel())
    const move = springTo(el, at, el.offsetHeight + 40, speed, 0.32, 0)
    move.onfinish = onGone
    // The last pixels are off the screen, so nobody has to wait for them.
    setTimeout(() => { if (move.playState === 'running') move.finish() }, 340)
  }

  const hold = {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      const el = sheet.current!
      if (!phone() || e.button || gone.current || (e.target as Element).closest('button')) return
      const at = now(el)
      el.getAnimations().forEach((a) => a.cancel())
      el.style.animation = 'none'
      el.style.transform = `translateY(${at}px)`
      grip.current = { from: e.clientY - at, path: [[e.timeStamp, e.clientY]], moved: false }
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const g = grip.current, el = sheet.current!
      if (!g) return
      g.path.push([e.timeStamp, e.clientY])
      if (!g.moved) {
        // A tap on the search field is still a tap.
        const by = e.clientY - g.path[0][1]
        if (Math.abs(by) < SLOP) return
        g.moved = true
        g.from += Math.sign(by) * SLOP
        e.currentTarget.setPointerCapture(e.pointerId)
      }
      const y = e.clientY - g.from
      el.style.transform = `translateY(${y < 0 ? -rubber(-y, el.offsetHeight) : y}px)`
      el.style.setProperty('--pulled', `${Math.max(0, y / el.offsetHeight)}`)
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const g = grip.current, el = sheet.current!
      if (!g) return
      grip.current = null
      // The speed of the last tenth of a second. A finger that stopped first has none.
      const first = g.path.find(([t]) => e.timeStamp - t < 100)
      const speed = first && e.timeStamp > first[0] ? ((e.clientY - first[1]) / (e.timeStamp - first[0])) * 1000 : 0
      const at = now(el)
      if (e.type !== 'pointercancel' && at > 0 && at + project(speed) > el.offsetHeight / 2) return leave(speed)
      el.style.setProperty('--pulled', '0')
      if (calm()) el.style.transform = 'none'
      else if (at) springTo(el, at, 0, at > 0 ? speed : 0, 0.4, 0)
    },
    onPointerCancel(e: PointerEvent<HTMLElement>) { hold.onPointerUp(e) },
  }
  return { leave, hold }
}
