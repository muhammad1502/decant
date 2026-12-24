// Lossless metadata removal: the image data is copied byte for byte and everything else is left out.
// From Plainframe (github.com/muhammad1502/plainframe), js/clean.js.

import { classifyJpeg, gifBlocks, jpegSegments, pngChunks, PNG_KEEP, webpChunks, WEBP_KEEP } from './meta'

export const STRIPPABLE = new Set(['jpeg', 'png', 'webp', 'gif'])
const MIME: Record<string, string> = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' }

export interface StripResult { blob: Blob; kept: string[] }

export function losslessStrip(b: Uint8Array, format: string, info: { orientation: number; hasIcc: boolean }, opts: { keepIcc: boolean }): StripResult {
  const parts: Uint8Array[] = [];
  const kept: string[] = [];
  if (format === 'jpeg') {
    parts.push(b.subarray(0, 2));
    const { segs } = jpegSegments(b);
    let wroteOrientation = false;
    for (const s of segs) {
      const kind = s.dataStart === undefined ? 'keep' : classifyJpeg(b, s);
      const keep = kind === 'keep' || (kind === 'icc' && opts.keepIcc);
      if (!keep) continue;
      parts.push(b.subarray(s.start, s.end));
      // A minimal EXIF block that only says which way is up goes right after JFIF/SOI.
      if (!wroteOrientation && info.orientation > 1 && (s.m === 0xe0 || s.m >= 0xc0)) {
        if (s.m === 0xe0) parts.push(orientationApp1(info.orientation));
        else parts.splice(parts.length - 1, 0, orientationApp1(info.orientation));
        wroteOrientation = true;
      }
    }
    if (info.orientation > 1) kept.push('Orientation, so the photo stays upright');
  } else if (format === 'png') {
    parts.push(b.subarray(0, 8));
    for (const c of pngChunks(b).chunks) {
      if (PNG_KEEP.has(c.type) || (c.type === 'iCCP' && opts.keepIcc)) parts.push(b.subarray(c.start, c.end));
    }
  } else if (format === 'webp') {
    const body: Uint8Array[] = [];
    let hasIcc = false;
    for (const c of webpChunks(b).chunks) {
      const keepIcc = c.type === 'ICCP' && opts.keepIcc;
      if (!WEBP_KEEP.has(c.type) && !keepIcc) continue;
      if (keepIcc) hasIcc = true;
      let chunk = b.subarray(c.start, c.end);
      if (c.type === 'VP8X') {
        chunk = chunk.slice();
        chunk[8] &= ~(0x08 | 0x04 | 0x01); // EXIF, XMP and reserved bits
        if (!hasIcc && !opts.keepIcc) chunk[8] &= ~0x20;
      }
      body.push(chunk);
    }
    const size = body.reduce((n, p) => n + p.length, 4);
    const head = new Uint8Array(12);
    head.set([0x52, 0x49, 0x46, 0x46], 0);
    new DataView(head.buffer).setUint32(4, size, true);
    head.set([0x57, 0x45, 0x42, 0x50], 8);
    parts.push(head, ...body);
  } else if (format === 'gif') {
    gifBlocks(b, (kind, start, end) => {
      if (kind === 'head' || kind === 'image' || kind === 'gce' || kind === 'loop' || kind === 'text' || kind === 'end') parts.push(b.subarray(start, end));
    });
  }
  if (opts.keepIcc && info.hasIcc) kept.push('Color profile');
  return { blob: new Blob(parts as BlobPart[], { type: MIME[format] }), kept };
}

function orientationApp1(o: number) {
  const a = new Uint8Array(36);
  const v = new DataView(a.buffer);
  v.setUint16(0, 0xffe1);
  v.setUint16(2, 34);
  a.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4); // "Exif\0\0"
  a.set([0x4d, 0x4d, 0, 0x2a], 10); // big-endian TIFF
  v.setUint32(14, 8);
  v.setUint16(18, 1); // one entry
  v.setUint16(20, 0x0112);
  v.setUint16(22, 3);
  v.setUint32(24, 1);
  v.setUint16(28, o);
  v.setUint32(32, 0); // no next IFD
  return a;
}

// ---- Redraw: decode, paint to a fresh canvas, encode a new file ----------
