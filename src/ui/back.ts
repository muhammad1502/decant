import { android } from './store'

/** What Back would close, from the top down. The Android app asks before the gesture starts, so it knows what to move. */
const sheet = () => [...document.querySelectorAll<HTMLElement>('.menu, dialog[open]')].at(-1)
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
    el.style.scale = `${1 - 0.1 * progress}`
  },
  cancel() {
    const el = sheet()
    if (!el) return
    el.style.transition = 'scale var(--snappy)'
    el.style.scale = ''
  },
  /** Returns 'key' when only a real Escape key can close what is open: the browser's own dropdown list. */
  go(): 'key' | 'done' | 'leave' {
    const el = sheet(), back = screen()
    if (CSS.supports('selector(select:open)') && document.querySelector('select:open')) { this.cancel(); return 'key' }
    if (el?.matches('dialog')) el.dispatchEvent(new Event('cancel', { cancelable: true }))
    else if (el) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    else if (back) {
      // The finger has already moved the screen, so it does not slide away a second time.
      const root = document.documentElement
      root.dataset.still = ''
      back.click()
      delete root.dataset.still
    }
    else return 'leave'
    return 'done'
  },
}
