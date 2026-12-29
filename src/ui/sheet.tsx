import type { ComponentChildren } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { tellBack } from './back'
import { useBottomSheet } from './spring'
import { Toast } from './toast'

/** Rises from the bottom on a phone, and sits in the middle of a wider screen. `tall` keeps its height while what is inside changes. `reading` lets the keyboard scroll it when nothing inside can be pressed. `firm` waits for an answer: only its own buttons and Escape close it. */
export function Sheet({ title, left, done = 'Done', tall, reading, firm, onClose, children }: { title: string; left?: ComponentChildren; done?: string; tall?: boolean; reading?: boolean; firm?: boolean; onClose: () => void; children: ComponentChildren | ((leave: () => void) => ComponentChildren) }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    dialog.current!.showModal()
    // The first button would show a focus ring that nobody asked for.
    dialog.current!.focus({ preventScroll: true })
    tellBack()
    return () => { setTimeout(tellBack) }
  }, [])
  const { leave, hold } = useBottomSheet(dialog, () => dialog.current?.close())
  return (
    <dialog ref={dialog} className="sheet" tabIndex={-1} data-tall={tall || undefined} data-firm={firm || undefined} aria-label={title}
      onClose={(e) => { if (e.target === dialog.current) onClose() }} onCancel={(e) => { if (e.target !== dialog.current) return; e.preventDefault(); leave() }} onPointerDown={(e) => { if (e.target === dialog.current && !firm) leave() }}>
      <div className="sheet-body">
        {firm ? <h2 className="firm-title">{title}</h2> : <header className="sheet-head" {...hold}>
          <span className="sheet-grab" aria-hidden="true" />
          <span className="sheet-left">{left}</span><h2>{title}</h2><button type="button" className="plain sheet-done" onClick={() => leave()}>{done}</button>
        </header>}
        <div className="sheet-scroll" tabIndex={reading ? 0 : undefined}>{typeof children === 'function' ? children(leave) : children}</div>
        <Toast fresh />
      </div>
    </dialog>
  )
}
