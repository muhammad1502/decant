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
  do { frames.push({ translate: `0 ${to + left}px` }); t += 1 / 120; left = springAt(t, from - to, speed, duration, bounce) } while (t < 1.5 && (Math.abs(left) > 0.5 || t < 0.1))
  frames.push({ translate: `0 ${to}px` })
  el.style.animation = 'none'
  el.style.translate = `0 ${to}px`
  return el.animate(frames, { duration: t * 1000 })
}

/** How far a thing gives when pulled past its end, as UIScrollView does it. */
export const rubber = (x: number, size: number) => (1 - 1 / ((x * 0.55) / size + 1)) * size
/** Where a flick would come to rest, with the slowing of a scrolling list on iOS (0.998 a millisecond). */
export const project = (speed: number) => (speed / 1000) * (0.998 / (1 - 0.998))

const SLOP = 6
const phone = () => matchMedia('(max-width: 734px)').matches
const now = (el: HTMLElement) => parseFloat(getComputedStyle(el).translate.split(' ')[1] ?? '0') || 0

/**
 * A bottom sheet that belongs to the finger: it can be caught while it moves, follows one to one, resists being pulled up, and
 * leaves or returns with the speed it was let go at. `leave` closes it the same way without a finger. Only on phones.
 */
export function useBottomSheet(sheet: RefObject<HTMLElement | null>, onGone: () => void) {
  const grip = useRef<{ from: number; path: [number, number][]; moved: boolean } | null>(null)
  const gone = useRef(false)

  const leave = (speed = 0) => {
    const el = sheet.current
    if (!el || gone.current) return
    gone.current = true
    el.dataset.closing = ''
    if (calm()) return onGone()
    if (!phone()) { setTimeout(onGone, 160); return }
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
      el.style.translate = `0 ${at}px`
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
      el.style.translate = `0 ${y < 0 ? -rubber(-y, el.offsetHeight) : y}px`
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
      if (calm()) el.style.translate = '0 0'
      else if (at) springTo(el, at, 0, at > 0 ? speed : 0, 0.4, 0)
    },
    onPointerCancel(e: PointerEvent<HTMLElement>) { hold.onPointerUp(e) },
  }
  return { leave, hold }
}
