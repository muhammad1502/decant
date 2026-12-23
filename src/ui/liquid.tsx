import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'

export interface LiquidHandle { kick: (force: number) => void }

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A liquid surface on two springs: one for how full it is, one for how it tilts.
 * `axis="y"` fills from the bottom, `axis="x"` from the left. `rest` is the lean it settles at. It only animates while it is moving.
 */
export function Liquid({ level, axis = 'y', rest = 0, from = level, ref, className = '' }: { level: number; rest?: number; from?: number; axis?: 'x' | 'y'; ref?: Ref<LiquidHandle>; className?: string }) {
  const path = useRef<SVGPathElement>(null)
  const state = useRef({ level: calm() ? level : from, speed: 0, tilt: 0, spin: 0, target: from, frame: 0, last: 0 })

  const draw = () => {
    const { level: l, tilt } = state.current
    // At the ends the surface sits past the edge, so a full vessel has no wavy rim.
    const at = 104 - l * 112
    const lean = tilt + rest
    const a = at + lean, b = at - lean
    path.current?.setAttribute('d', axis === 'y'
      ? `M0,${a} C30,${a + lean * 1.4} 70,${b - lean * 1.4} 100,${b} V104 H0 Z`
      : `M${100 - a},0 C${100 - a - lean * 1.4},30 ${100 - b + lean * 1.4},70 ${100 - b},100 H-4 V0 Z`)
  }
  const step = (now: number) => {
    const s = state.current
    const dt = Math.min(0.032, (now - s.last) / 1000 || 0.016)
    s.last = now
    s.speed += ((s.target - s.level) * 90 - s.speed * 13) * dt
    s.level += s.speed * dt
    s.spin += (-s.tilt * 110 - s.spin * 3.2) * dt
    s.tilt += s.spin * dt
    draw()
    const resting = Math.abs(s.target - s.level) < 0.001 && Math.abs(s.speed) < 0.001 && Math.abs(s.tilt) < 0.05 && Math.abs(s.spin) < 0.5
    if (resting) { s.level = s.target; s.tilt = s.spin = s.speed = 0; draw(); s.frame = 0 } else s.frame = requestAnimationFrame(step)
  }
  const wake = () => { const s = state.current; if (!s.frame) { s.last = performance.now(); s.frame = requestAnimationFrame(step) } }

  useImperativeHandle(ref, () => ({ kick: (force) => { if (calm()) return; state.current.spin += Math.max(-160, Math.min(160, force)); wake() } }))
  useEffect(() => {
    const s = state.current
    if (s.target === level && s.level === level) { draw(); return }
    s.target = level
    if (calm()) { s.level = level; draw(); return }
    s.spin += (level - s.level) * 60
    wake()
  }, [level])
  useEffect(() => { draw(); return () => { cancelAnimationFrame(state.current.frame); state.current.frame = 0 } }, [])

  return <svg className={`liquid ${className}`} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path ref={path} fill="currentColor" /></svg>
}
