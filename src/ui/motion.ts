// Movement for the whole app, Figma section 15. One rule: a list, a sheet and a page grow out of what was pressed, and go back into it.
// What leaves is the real element, put back on the page as a picture once Preact has let go of it. So the page under it can be pressed at once.
import { phone, springAt } from './spring'

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Damping and stiffness, the same values as Wimpy. */
const linear = CSS.supports('transition-timing-function', 'linear(0, 1)')
function timing(damping: number, stiffness: number) {
  const left = (t: number) => springAt(t, 1, 0, (2 * Math.PI) / Math.sqrt(stiffness), 1 - damping)
  let end = 0
  for (let t = 0; t < 1; t += 0.001) if (Math.abs(left(t)) > 0.005) end = t
  // Stretched to end exactly at 1. A last step of half a percent is a jolt of four pixels on a page.
  const all = 1 - left(end), points = Array.from({ length: 25 }, (_, n) => ((1 - left((end * n) / 24)) / all).toFixed(4))
  return { duration: Math.round(end * 1000), easing: linear ? `linear(${points.join()})` : 'cubic-bezier(0.2, 0, 0, 1)' }
}
/** Everything that travels. */
export const FLOW = timing(1, 800)
/** Opacity and color. */
export const FADE = timing(1, 1600)
/** Buttons and switches. */
const SMALL = timing(0.9, 1400)
for (const [name, t] of Object.entries({ flow: FLOW, fade: FADE, small: SMALL })) document.documentElement.style.setProperty(`--${name}`, `${t.duration}ms ${t.easing}`)

/** The first picture of something new can take long to draw. Then every movement waits for it, or it would jump ahead. */
let watched = 0
function steady() {
  const begins = !watched
  watched = 4
  if (!begins || !document.getAnimations) return
  let last = performance.now()
  const look = () => {
    const now = performance.now(), lost = Math.min(now - last - 17, 120)
    last = now
    if (lost > 8) for (const a of document.getAnimations()) if (a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity) a.currentTime = Math.max(0, Number(a.currentTime) - lost)
    if (--watched) requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}
/** Plays something once. What `leaves` is taken off the page at the end. */
export function run(el: Element, frames: Keyframe[], time: KeyframeAnimationOptions = FLOW, leaves = false) {
  const a = el.animate(frames, { fill: leaves ? 'both' : 'backwards', ...time })
  steady()
  if (leaves) a.finished.then(() => el.remove(), () => el.remove())
  return a
}
/** New things rise a little and fade in, one after another. Only the first six wait. */
export const rise = (els: Iterable<Element>, wait = 0) => [...els].forEach((el, i) => {
  const delay = wait + 16 * Math.min(i, 6)
  if (calm()) run(el, [{ opacity: 0 }, { opacity: 1 }], { ...FADE, delay: wait })
  else run(el, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { ...FLOW, delay })
})

/** What was pressed last. Something that opens right after it comes from there. */
let last: { el: Element; time: number } | undefined
addEventListener('click', (e) => { const el = (e.target as Element).closest?.('button, a'); last = el ? { el, time: performance.now() } : undefined }, true)
export const pressed = () => (last?.el.isConnected && performance.now() - last.time < 1000 ? last.el : undefined)

const LISTS = '.work-scroll, .page, .sheet-scroll, .side-scroll'
interface Origin { rect: DOMRect; round: string; look: HTMLElement }
/** Where a button or row is and how it looks, when it can be seen. */
export function origin(el?: Element | null): Origin | undefined {
  if (!el?.isConnected || el.closest('[data-ghost]')) return
  const rect = el.getBoundingClientRect(), view = el.closest(LISTS)?.getBoundingClientRect()
  if (!rect.width || rect.bottom < (view?.top ?? 0) || rect.top > (view?.bottom ?? innerHeight)) return
  const s = getComputedStyle(el), look = el.cloneNode(true) as HTMLElement
  look.setAttribute('aria-hidden', 'true')
  look.removeAttribute('data-back')
  look.tabIndex = -1
  if (s.backgroundColor === 'rgba(0, 0, 0, 0)') look.style.background = 'var(--panel)'
  return { rect, look, round: `${Math.min(parseFloat(s.borderTopLeftRadius) || 0, rect.height / 2)}px` }
}
const corners = (el: Element) => { const s = getComputedStyle(el); return `${s.borderTopLeftRadius} ${s.borderTopRightRadius} ${s.borderBottomRightRadius} ${s.borderBottomLeftRadius}` }
/** The place of a button, as a pose of something that lies in `box`. */
function small({ rect: r, round }: Origin, box: DOMRect) {
  const x = r.left < box.left ? r.left - box.left : r.right > box.right ? r.right - box.right : 0, left = Math.max(0, r.left - box.left - x)
  return { x, left, pose: { transform: `translate(${x}px, ${r.top - box.top}px)`, clipPath: `inset(0px ${Math.max(0, box.right + x - r.right)}px ${Math.max(0, box.height - r.height)}px ${left}px round ${round})` } }
}
/** Lays the look of the button over the panel, so one turns into the other. */
function cover(panel: HTMLElement, o: Origin, left: number, opening: boolean) {
  Object.assign(o.look.style, { position: 'absolute', zIndex: '9', margin: '0', top: `${panel.scrollTop}px`, left: `${left}px`, width: `${o.rect.width}px`, height: `${o.rect.height}px`, pointerEvents: 'none' })
  panel.append(o.look)
  if (opening) run(o.look, [{ opacity: 1 }, { opacity: 0 }], { duration: 80 }, true)
  else run(o.look, [{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1, offset: 0.7 }, { opacity: 1 }], { ...FLOW, fill: 'both' })
}

/** What is leaving right now, by what it came from. Pressed again, it turns around where it is. */
let leaving: { from?: Element; el: HTMLElement } | undefined

/** Opens a panel out of `o`. `inner` keeps to the edge where reading starts while the panel is cut to size. */
export function grow(panel: HTMLElement, o: Origin | undefined, inner?: Element | null, from?: Element) {
  const turned = leaving && from && leaving.from === from && leaving.el.isConnected ? leaving.el : undefined, start = turned && poseOf(turned)
  if (turned) {
    if (turned.previousElementSibling?.matches('.shade')) turned.previousElementSibling.remove()
    turned.getAnimations().forEach((a) => a.cancel())
    turned.remove()
    leaving = undefined
  }
  if (calm()) return run(panel, [{ opacity: 0 }, { opacity: 1 }], FADE)
  if (!o) return run(panel, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }])
  const box = panel.getBoundingClientRect(), { x, left, pose } = small(o, box), shadow = getComputedStyle(panel).boxShadow
  if (!start) {
    cover(panel, o, o.rect.left - box.left - x, true)
    if (inner && left) run(inner, [{ transform: `translateX(${left}px)` }, { transform: 'none' }])
  }
  // The cut hides the shadow, so it comes in after it.
  if (inner && !phone()) run(panel, [{ boxShadow: 'none' }, { boxShadow: shadow }], { ...FADE, delay: FLOW.duration })
  return run(panel, [start ?? pose, { transform: 'none', clipPath: `inset(0px round ${corners(panel)})` }])
}
/** Where something is now, also halfway through a movement. */
function poseOf(el: Element) {
  const s = getComputedStyle(el)
  return { transform: s.transform, clipPath: s.clipPath === 'none' ? `inset(0px round ${corners(el)})` : s.clipPath, opacity: s.opacity }
}

const SCROLLS = '.sheet-scroll, .work-scroll, .side-scroll, .chips'
/** Takes the measure of something that Preact is about to remove. The answer puts it back where it was, as a picture that can't be pressed. */
export function keep(el: HTMLElement) {
  const pose = poseOf(el), host = el.parentElement?.closest<HTMLElement>('dialog, .side, .app')
  el.getAnimations().forEach((a) => a.cancel())
  el.style.transform = 'none'
  const s = getComputedStyle(el), { left, top } = el.getBoundingClientRect(), { width, height } = s
  const scrolls = [el, ...el.querySelectorAll(SCROLLS)].filter((e) => e.scrollTop || e.scrollLeft).map((e) => [e, e.scrollTop, e.scrollLeft] as const)
  return () => {
    for (const e of [el, ...el.querySelectorAll('[id], [name], [data-back]')]) for (const a of ['id', 'name', 'data-back']) e.removeAttribute(a)
    el.dataset.ghost = ''
    el.inert = true
    el.setAttribute('aria-hidden', 'true')
    Object.assign(el.style, { position: 'fixed', inset: 'auto', left: `${left}px`, top: `${top}px`, width, height, maxHeight: 'none', maxWidth: 'none', margin: '0', transform: '' })
    ;(host?.isConnected ? host : document.querySelector('.app')!).append(el)
    for (const [e, y, x] of scrolls) e.scrollTo({ top: y, left: x, behavior: 'instant' })
    return { el, pose }
  }
}
/** The way back of `grow`, for something `keep` has put back. */
export function shrink({ el, pose }: ReturnType<ReturnType<typeof keep>>, from?: Element | null, inner?: Element | null) {
  const o = origin(from)
  if (calm()) return run(el, [{ opacity: pose.opacity }, { opacity: 0 }], FADE, true)
  if (!o) return run(el, [pose, { opacity: 0, transform: 'translateY(16px)', clipPath: pose.clipPath }], FADE, true)
  const box = el.getBoundingClientRect(), { x, left, pose: end } = small(o, box)
  cover(el, o, o.rect.left - box.left - x, false)
  if (inner && left) run(inner, [{ transform: 'none' }, { transform: `translateX(${left}px)` }], { ...FLOW, fill: 'both' })
  leaving = { from: from!, el }
  // What it goes back into is not also under it.
  const door = from as HTMLElement, list = door.closest(LISTS), top = list?.scrollTop ?? 0
  // It goes along when the list under it is scrolled.
  const follow = () => { el.style.translate = `0 ${top - list!.scrollTop}px` }
  const shown = () => { door.style.opacity = ''; list?.removeEventListener('scroll', follow) }
  list?.addEventListener('scroll', follow, { passive: true })
  door.style.opacity = '0'
  const a = run(el, [pose, { ...end, opacity: 1 }], FLOW, true)
  a.finished.then(shown, shown)
  return a
}
/** The dark behind a sheet goes with it. */
export function lighten(el: Element, opacity: string) {
  const shade = document.createElement('div')
  shade.className = 'shade'
  el.before(shade)
  run(shade, [{ opacity }, { opacity: 0 }], FLOW, true)
}

/** Called while a new place is drawn, before the old one is gone. The answer plays the change once the new one is there. */
export function turn(from: string, to: string) {
  const parts = () => [document.querySelector<HTMLElement>('.app > main:not([data-ghost])'), document.querySelector<HTMLElement>('.app > .side:not([data-ghost])')] as const
  const door = (place: string) => document.querySelector(`main:not([data-ghost]) a[href="#${place}"]`), deeper = from === 'settings' && /formats|favorites/.test(to), back = to === 'settings' && /formats|favorites/.test(from)
  const [main, side] = parts(), o = deeper ? origin(door(to)) : undefined, wide = !document.querySelector('.tab-bar')
  const old = [main, wide ? null : side].filter((e) => !!e).map(keep)
  return () => {
    const [main, side] = parts()
    if (!main) return
    if (deeper && !calm()) {
      // The page it came from stays under it until it is covered.
      const { el } = old[0]()
      el.style.zIndex = '0'
      main.dataset.over = ''
      const off = () => { el.remove(); delete main.dataset.over }
      grow(main, o).finished.then(off, off)
    } else if (back && !calm()) shrink(old[0](), door(from))
    else {
      if (!calm()) for (const put of old) run(put().el, [{ opacity: 1 }, { opacity: 0 }], { duration: 60 }, true)
      // The bar of the tabs never moves. On a wide screen neither does the panel at the side, only what is in it.
      for (const el of [main, ...(side ? (wide ? side.children : [side]) : [])]) {
        const r = el.getBoundingClientRect(), transformOrigin = `${innerWidth / 2 - r.left}px ${innerHeight / 2 - r.top}px`
        run(el, calm() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'scale(0.94)', transformOrigin }, { opacity: 1, transform: 'none', transformOrigin }], calm() ? FADE : { ...FLOW, delay: 40 })
      }
    }
  }
}

/** Every row goes from its old place to its new one. Called while a list is drawn, before it changes; the answer plays it. */
export function arrange(list: HTMLElement | null, next: string[], lifted?: string) {
  const height = list?.offsetHeight ?? 0, was = new Map<string, number>(), rows = [...(list?.children ?? [])] as HTMLElement[]
  for (const el of rows) was.set(el.dataset.id!, el.offsetTop + new DOMMatrix(getComputedStyle(el).transform).f)
  // One that a finger pulled away is gone already.
  const gone = rows.filter((el) => !next.includes(el.dataset.id!) && !('pulled' in el.dataset)).map((el) => keep(el.firstElementChild as HTMLElement))
  return (list: HTMLElement) => {
    const rows = [...list.children] as HTMLElement[], fresh = rows.filter((r) => !was.has(r.dataset.id!)), edge = list.getBoundingClientRect().top
    const seen = (top: number) => edge + top > -80 && edge + top < innerHeight
    for (const put of gone) run(put().el, [{ opacity: 1 }, { opacity: 0 }], { duration: 80 }, true)
    if (!calm()) {
      for (const el of rows) {
        const old = was.get(el.dataset.id!), by = (old ?? 0) - el.offsetTop
        if (old === undefined || el.dataset.id === lifted) continue
        el.getAnimations().forEach((a) => a.cancel())
        if (by && (seen(old) || seen(el.offsetTop))) run(el, [{ transform: `translateY(${by}px)` }, { transform: 'none' }])
      }
      const more = list.offsetHeight - height
      if (was.size && more) {
        // The card is cut to its old height first. It may be larger than the new one.
        const round = getComputedStyle(list).borderTopLeftRadius
        list.style.overflow = 'visible'
        const off = () => { list.style.overflow = '' }
        run(list, [{ clipPath: `inset(0px 0px ${more}px round ${round})` }, { clipPath: `inset(0px round ${round})` }]).finished.then(off, off)
      }
    }
    rise(fresh.filter((r) => seen(r.offsetTop)))
  }
}
