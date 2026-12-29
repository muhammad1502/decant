/** Only the copy on Cloudflare counts anything. scripts/cloudflare.mjs puts Cloudflare's visit counter in that page. */
export const counted = !!document.querySelector('script[data-cf-beacon]')
/** Test browsers would spoil the numbers, and some people tell their browser to say no. */
const on = counted && !navigator.webdriver && !(navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl

let waiting: [name: string, detail: string, amount: number][] = []
let timer = 0
function send() {
  clearTimeout(timer)
  for (; waiting.length; waiting = waiting.slice(50)) navigator.sendBeacon('./count', JSON.stringify(waiting.slice(0, 50)))
}

/**
 * Adds one to a daily total. `detail` is a format or a choice from a fixed list, never something from a person's file,
 * and `amount` is a size or a time that is added up. See scripts/cloudflare-worker.js.
 */
export function count(name: string, detail = '', amount = 0) {
  if (!on) return
  waiting.push([name, detail, Math.round(amount)])
  clearTimeout(timer)
  timer = window.setTimeout(send, 3000)
}
const said = new Set<string>()
/** For things that fire many times, such as a slider. */
export function countOnce(name: string, detail = '') {
  if (said.has(name + detail)) return
  said.add(name + detail)
  count(name, detail)
}

/** What is known when the page opens. The date of the last visit stays on the device, and only "new" or "back" is sent. */
export function countOpen(installed: boolean) {
  if (!on) return
  count('open', installed ? 'installed' : 'browser')
  const side = Math.min(screen.width, screen.height)
  count('device', side < 600 ? 'phone' : matchMedia('(pointer: coarse)').matches ? 'tablet' : 'desktop')
  try { const from = new URL(document.referrer).hostname; if (from !== location.hostname) count('came from', from) } catch { /* opened directly */ }
  try {
    const today = new Date().toISOString().slice(0, 10), last = localStorage.getItem('last-visit')
    if (last !== today) { count('person', last ? 'back' : 'new'); localStorage.setItem('last-visit', today) }
  } catch { /* private window */ }
  addEventListener('appinstalled', () => count('install'))
  addEventListener('error', () => countOnce('crash'))
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') send() })
}
