import type { ReactNode } from 'react'
import type { Family } from '../formats'
import { Liquid } from './liquid'

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
/** What is inside each kind of file, drawn around the middle of a 24 by 22 box. */
const GLYPHS: Record<Family, ReactNode> = {
  image: <><circle cx="6.5" cy="5.5" r="2.6" fill="currentColor" /><path d="M1 20 9 10.5l4.5 5L17 11l6 9Z" fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></>,
  document: <path d="M3 3h18M3 11h18M3 19h11" {...line} />,
  data: <path d="M3 2.5h18v17H3ZM3 8.5h18M3 14h18M10 2.5v17" {...line} strokeWidth="2.2" />,
  video: <path d="M7 3.2v15.6L20 11Z" fill="currentColor" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />,
  audio: <><path d="M9 17V4.5L20 2v12.5" {...line} /><ellipse cx="6" cy="17" rx="3.6" ry="3" fill="currentColor" /><ellipse cx="17" cy="14.5" rx="3.6" ry="3" fill="currentColor" /></>,
  archive: <path d="M12 1v3M12 7.5v3M9 14h6v6H9Z" {...line} />,
  font: <path d="M2 19 9 3l7 16M4.8 13.5h8.4M22 10v9M22 14.5a3 3 0 1 0 0 .1" {...line} strokeWidth="2.3" />,
}

/** A file you can recognize without reading. `level` fills it like a glass while it is being made. */
export function FileIcon({ family, ext, level }: { family: Family; ext?: string; level?: number }) {
  return (
    <svg className="file-icon" data-family={family} data-filling={level === undefined ? undefined : ''} viewBox="0 0 48 60" aria-hidden="true">
      <use href="#file-sheet" className="file-sheet" />
      {level !== undefined && <g clipPath="url(#file-clip)" className="file-liquid"><Liquid level={level} rest={2} /></g>}
      <path className="file-fold" d="M30 2v9a5 5 0 0 0 5 5h9Z" />
      <g transform={ext ? 'translate(12 19)' : 'translate(12 23)'}>{GLYPHS[family]}</g>
      {ext && <text x="24" y="53.5" textAnchor="middle" fontWeight="750" fontSize={ext.length > 4 ? 8.5 : 11}>{ext.toUpperCase()}</text>}
    </svg>
  )
}

/** Shapes every icon shares. Drawn once per page. */
export const FileShapes = () => <>
  <path id="file-sheet" d="M10 2h20l14 14v36a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6V8a6 6 0 0 1 6-6Z" />
  <clipPath id="file-clip"><path d="M10 2h20l14 14v36a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6V8a6 6 0 0 1 6-6Z" /></clipPath>
</>
