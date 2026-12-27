import { useStore } from './store'

/** One short message at a time. The outer element stays in the page, because screen readers only follow changes inside one they know. */
export function Toast() {
  const { toast, toastKey, undo, undoLabel } = useStore()
  return (
    <div role="status" aria-live="polite">
      <div className="toast" data-on={toast ? '' : undefined} key={toastKey}>{toast}{undo && <button type="button" onClick={undo}>{undoLabel}</button>}</div>
    </div>
  )
}
