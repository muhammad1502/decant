import type { ComponentChildren } from 'preact'
import type { Family } from '../formats'

const line = { fill: 'none', stroke: 'currentColor', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const
/** What is inside each kind of file, drawn around the middle of a 24 by 22 box. */
const GLYPHS: Record<Family, ComponentChildren> = {
  image: <><circle cx="6.5" cy="5.5" r="2.6" fill="currentColor" /><path d="M1 20 9 10.5l4.5 5L17 11l6 9Z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" /></>,
  document: <path d="M3 3h18M3 11h18M3 19h11" {...line} />,
  data: <path d="M3 2.5h18v17H3ZM3 8.5h18M3 14h18M10 2.5v17" {...line} stroke-width="2.2" />,
  video: <path d="M7 3.2v15.6L20 11Z" fill="currentColor" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" />,
  audio: <><path d="M9 17V4.5L20 2v12.5" {...line} /><ellipse cx="6" cy="17" rx="3.6" ry="3" fill="currentColor" /><ellipse cx="17" cy="14.5" rx="3.6" ry="3" fill="currentColor" /></>,
  archive: <path d="M12 1v3M12 7.5v3M9 14h6v6H9Z" {...line} />,
  font: <path d="M2 19 9 3l7 16M4.8 13.5h8.4M22 10v9M22 14.5a3 3 0 1 0 0 .1" {...line} stroke-width="2.3" />,
}

/** A file you can recognize without reading. */
export function FileIcon({ family, ext }: { family: Family; ext?: string }) {
  return (
    <svg className="file-icon" data-family={family} viewBox="0 0 48 60" aria-hidden="true">
      <use href="#file-sheet" className="file-sheet" />
      <path className="file-fold" d="M30 2v9a5 5 0 0 0 5 5h9Z" />
      <g transform={ext ? 'translate(12 19)' : 'translate(12 23)'}>{GLYPHS[family]}</g>
      {ext && <text x="24" y="53.5" text-anchor="middle" font-weight="750" font-size={ext.length > 4 ? 8.5 : 11}>{ext.toUpperCase()}</text>}
    </svg>
  )
}

/** The shape every icon shares. Drawn once per page. */
export const FileShapes = () => <svg width="0" height="0" style="position:absolute" aria-hidden="true"><path id="file-sheet" d="M10 2h20l14 14v36a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6V8a6 6 0 0 1 6-6Z" /></svg>
