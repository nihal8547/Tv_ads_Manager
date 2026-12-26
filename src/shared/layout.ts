import type { Orientation } from '@/db/schema';

/** How one ad sits in one screen shape. The phone preview and the server both use this. */
export type Layout = {
  fit: 'cover' | 'contain';
  zoom: number; // 1 to 4
  x: number; // -1 to 1: which side is favoured when the picture and the frame differ
  y: number;
  rotation: 0 | 90 | 180 | 270;
  background: 'blur' | 'black' | 'white';
};

export const FRAME: Record<Orientation, { w: number; h: number }> = {
  landscape: { w: 1920, h: 1080 },
  portrait: { w: 1080, h: 1920 },
};

/** The picture's box inside the frame, after rotation. It can be larger than the frame. */
export function place(frame: { w: number; h: number }, source: { w: number; h: number }, layout: Layout) {
  const sideways = layout.rotation % 180 !== 0;
  const w0 = sideways ? source.h : source.w;
  const h0 = sideways ? source.w : source.h;
  const pick = layout.fit === 'cover' ? Math.max : Math.min;
  const scale = pick(frame.w / w0, frame.h / h0) * layout.zoom;
  const w = w0 * scale;
  const h = h0 * scale;
  return {
    w, h, scale,
    left: (frame.w - w) / 2 + (layout.x * Math.abs(w - frame.w)) / 2,
    top: (frame.h - h) / 2 + (layout.y * Math.abs(h - frame.h)) / 2,
  };
}

const clamp = (n: unknown, lo: number, hi: number, or: number) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or;
};

export function cleanLayout(input: unknown): Layout {
  const v = (input ?? {}) as Record<string, unknown>;
  const rotation = Number(v.rotation);
  return {
    fit: v.fit === 'cover' ? 'cover' : 'contain',
    zoom: clamp(v.zoom, 1, 4, 1),
    x: clamp(v.x, -1, 1, 0),
    y: clamp(v.y, -1, 1, 0),
    rotation: rotation === 90 || rotation === 180 || rotation === 270 ? rotation : 0,
    background: v.background === 'black' || v.background === 'white' ? v.background : 'blur',
  };
}

/** Fills the screen when little would be cut off, else shows the whole picture. */
export function defaultLayout(orientation: Orientation, source: { w: number; h: number }): Layout {
  const f = FRAME[orientation];
  const ratio = source.w / source.h / (f.w / f.h);
  const close = ratio > 0.87 && ratio < 1.15;
  return { fit: close ? 'cover' : 'contain', zoom: 1, x: 0, y: 0, rotation: 0, background: 'blur' };
}

/** The finished file a screen plays. Upright TVs whose picture stays sideways get a file turned for them. */
export type Variant = 'landscape' | 'portrait' | 'portrait90' | 'portrait270';
export const variantFor = (s: { orientation: Orientation; turn: number }): Variant =>
  s.orientation === 'landscape' ? 'landscape' : s.turn === 90 ? 'portrait90' : s.turn === 270 ? 'portrait270' : 'portrait';
