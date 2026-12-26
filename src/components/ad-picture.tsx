import type { Orientation } from '@/db/schema';
import { FRAME, place, type Layout } from '@/shared/layout';

export type Pictured = { width: number | null; height: number | null; thumb: string | null; preview: string | null; layouts: Record<Orientation, Layout> };
const pct = (n: number) => `${(n * 100).toFixed(3)}%`;

/** An ad as it looks on a TV. Uses the same sums as the server's finished file. */
export function AdPicture({ ad, orientation, layout = ad.layouts[orientation], large, alt = '' }: { ad: Pictured; orientation: Orientation; layout?: Layout; large?: boolean; alt?: string }) {
  const frame = FRAME[orientation];
  const src = large ? ad.preview : ad.thumb;
  const shape = { aspectRatio: `${frame.w} / ${frame.h}`, background: layout.background === 'white' ? '#fff' : '#000' };
  if (!src || !ad.width || !ad.height) return <div className="frame quiet" style={shape}><div className="name-card">{alt || 'Preparing'}</div></div>;
  const p = place(frame, { w: ad.width, h: ad.height }, layout);
  const sideways = layout.rotation % 180 !== 0;
  return (
    <div className="frame" style={shape}>
      {layout.background === 'blur' && <img className="back" src={src} alt="" draggable={false} />}
      <img src={src} alt={alt} draggable={false} style={{
        width: pct((sideways ? p.h : p.w) / frame.w), height: pct((sideways ? p.w : p.h) / frame.h),
        left: pct((p.left + p.w / 2) / frame.w), top: pct((p.top + p.h / 2) / frame.h),
        transform: `translate(-50%, -50%) rotate(${layout.rotation}deg)`,
      }} />
    </div>
  );
}
