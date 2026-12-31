import { useEffect, useLayoutEffect, useState } from 'preact/hooks'
import { android } from './store'

export type Place = 'convert' | 'clean' | 'settings' | 'formats' | 'favorites'
/** What Back walks through from each place. Convert is always at the bottom, so tabs never pile up. */
const PATHS: Record<Place, Place[]> = { convert: ['convert'], clean: ['convert', 'clean'], settings: ['convert', 'settings'], formats: ['convert', 'settings', 'formats'], favorites: ['convert', 'settings', 'favorites'] }
const here = (): Place => { const at = location.hash.slice(1); return Object.hasOwn(PATHS, at) ? (at as Place) : 'convert' }

/** Each step in the browser's history knows how deep it is, and how many sheets were open over it. */
interface Step { level: number; over?: number }
const step = () => history.state as Step | null
let place = here(), level = 0, open = 0, moving = false
/** Where a press leads, until the history has caught up. */
let wanted: Place | undefined
const listeners = new Set<() => void>()
const show = (p: Place) => { if (p !== place) { place = p; listeners.forEach((l) => l()) } }
const goBack = (steps: number) => { moving = true; history.go(-steps) }

function settle() {
  if (!wanted || moving) return
  const path = PATHS[wanted], deep = path.length - 1
  if (level > deep) return goBack(level - deep)
  if (here() !== path[level] || step()?.over) history.replaceState({ level }, '', `#${path[level]}`)
  while (level < deep) history.pushState({ level: ++level }, '', `#${path[level]}`)
  wanted = undefined
}
export function go(to: Place) { wanted = to; show(to); settle() }

function follow() {
  const own = moving
  moving = false
  const now = step()
  // An address typed by hand, or set by a script, is a new step on top.
  if (now?.level === undefined) { if (here() !== place) { level++; wanted = here() } history.replaceState({ level }, '') }
  else level = now.level
  const over = step()!.over ?? 0
  if (wanted) { show(wanted); settle() }
  else if (over > open) goBack(1)
  // A sheet that opened while the step of the last one was being taken away needs a step again.
  else if (over < open) { if (own) history.pushState({ level: ++level, over: open }, ''); else backGesture.go() }
  else show(here())
}
addEventListener('popstate', follow)
// An address change sends both events. The first may already be going back.
addEventListener('hashchange', () => { if (!moving) follow() })
document.addEventListener('click', (e) => {
  const link = (e.target as Element).closest?.('a[href^="#"]')
  if (!link || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  go(link.getAttribute('href')!.slice(1) as Place)
})
// A reload keeps its steps. A new visit gets Convert under the place it asked for.
if (step()?.level !== undefined) follow()
else if (place === 'convert') history.replaceState({ level }, '')
else go(place)

export function usePlace() {
  const [now, set] = useState(place)
  useEffect(() => { const l = () => set(place); listeners.add(l); l(); return () => { listeners.delete(l) } }, [])
  return now
}
/** While this is on the screen, Back closes it and nothing else. */
export function useBackCloses() {
  useLayoutEffect(() => {
    history.pushState({ level: ++level, over: ++open }, '')
    tellBack()
    return () => {
      open--
      // Closed by its own button, so its step goes too.
      if (!moving && !wanted && (step()?.over ?? 0) > open) goBack(1)
      setTimeout(tellBack)
    }
  }, [])
}

/** What Back would close, from the top down. The Android app asks before the gesture starts, so it knows what to move. */
const sheet = () => [...document.querySelectorAll<HTMLElement>('.menu:not([data-ghost]), dialog[open]')].at(-1)
const screen = () => document.querySelector<HTMLElement>('[data-back]')
export const tellBack = () => android?.back(sheet() ? 'sheet' : screen() ? 'screen' : '')

/** Called by MainActivity.java. A whole screen is moved there, because Android can do that without redrawing the page. */
export const backGesture = {
  /** The sheet gives way under the finger: Android's own amount, a tenth of its size. */
  move(progress: number) {
    const el = sheet()
    if (!el) return
    el.style.transition = 'none'
    el.style.transformOrigin = '50% 100%'
    el.style.transform = `scale(${1 - 0.1 * progress})`
  },
  cancel() {
    const el = sheet()
    if (!el) return
    el.style.transition = 'transform 0.3s'
    el.style.transform = 'none'
  },
  /** Returns 'key' when only a real Escape key can close what is open: the browser's own dropdown list. */
  go(): 'key' | 'done' | 'leave' {
    const el = sheet(), back = screen()
    if (CSS.supports('selector(select:open)') && document.querySelector('select:open')) { this.cancel(); return 'key' }
    if (el?.matches('dialog')) el.dispatchEvent(new Event('cancel', { cancelable: true }))
    else if (el) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    else if (back) back.click()
    else return 'leave'
    return 'done'
  },
}
