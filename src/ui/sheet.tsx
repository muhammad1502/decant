import type { ComponentChildren } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { useBackCloses } from './back'
import { grow, keep, lighten, origin, pressed, shrink } from './motion'
import { drop, useBottomSheet } from './spring'
import { Toast } from './toast'

/** At the bottom of a phone, and in the middle of a wider screen. It grows out of what was pressed and goes back into it. `tall` keeps its height while what is inside changes. `reading` lets the keyboard scroll it when nothing inside can be pressed. `firm` waits for an answer: only its own buttons and Escape close it. */
export function Sheet({ title, left, done = 'Done', tall, reading, firm, onClose, children }: { title: string; left?: ComponentChildren; done?: string; tall?: boolean; reading?: boolean; firm?: boolean; onClose: () => void; children: ComponentChildren | ((leave: () => void) => ComponentChildren) }) {
  const dialog = useRef<HTMLDialogElement>(null)
  // Set once it is told to go. A finger gives it a speed, and then it goes down instead of back.
  const gone = useRef<{ speed?: number }>(undefined)
  const leave = (speed?: number) => { if (!gone.current) { gone.current = { speed }; onClose() } }
  useLayoutEffect(() => {
    const el = dialog.current!, from = pressed(), o = origin(from)
    el.showModal()
    // The first button would show a focus ring that nobody asked for.
    el.focus({ preventScroll: true })
    grow(el, o, el.firstElementChild, from)
    return () => {
      const dark = getComputedStyle(el, '::backdrop').opacity || '1', at = new DOMMatrix(getComputedStyle(el).transform).f, put = gone.current && keep(el), speed = gone.current?.speed
      // Closed here and not by its removal, so that the focus goes back to what was pressed.
      if (el.open) el.close()
      if (put) queueMicrotask(() => {
        const left = put()
        lighten(el, dark)
        if (speed === undefined) shrink(left, from, el.firstElementChild)
        else drop(el, at, speed).onfinish = () => el.remove()
      })
    }
  }, [])
  useBackCloses()
  const hold = useBottomSheet(dialog, leave)
  return (
    <dialog ref={dialog} className="sheet" tabIndex={-1} data-tall={tall || undefined} data-firm={firm || undefined} aria-label={title}
      onClose={(e) => { if (e.target === dialog.current && !gone.current) onClose() }} onCancel={(e) => { if (e.target !== dialog.current) return; e.preventDefault(); leave() }} onPointerDown={(e) => { if (e.target === dialog.current && !firm) leave() }}>
      <div className="sheet-body">
        {firm ? <h2 className="firm-title">{title}</h2> : <header className="sheet-head" {...hold}>
          <span className="sheet-grab" aria-hidden="true" />
          <span className="sheet-left">{left}</span><h2>{title}</h2><button type="button" className="plain sheet-done" onClick={() => leave()}>{done}</button>
        </header>}
        <div className="sheet-scroll" tabIndex={reading ? 0 : undefined}>{typeof children === 'function' ? children(() => leave()) : children}</div>
        <Toast fresh />
      </div>
    </dialog>
  )
}
