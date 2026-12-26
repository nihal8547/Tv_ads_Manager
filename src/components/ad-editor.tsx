'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { deleteAd, saveAd } from '@/app/actions';
import type { Orientation } from '@/db/schema';
import type { Ad } from '@/server/ads';
import type { ScreenRow } from '@/server/screens';
import { FRAME, place, type Layout } from '@/shared/layout';
import { ErrorLine, Segment, Sheet, Stepper, useAct } from './act';
import { AdPicture } from './ad-picture';
import { Head, Icon } from './ui';
import { IMAGES, sendFile, VIDEOS } from './uploader';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function AdEditor({ tenant, ad, screens, isNew }: { tenant: number; ad: Ad; screens: ScreenRow[]; isNew: boolean }) {
  const router = useRouter();
  const { busy, error, run, setError } = useAct();
  // Opens on the shape of the screens this ad will play on.
  const [shape, setShape] = useState<Orientation>(screens.length && screens.every((s) => s.orientation === 'portrait') ? 'portrait' : 'landscape');
  const [title, setTitle] = useState(ad.title);
  const [layouts, setLayouts] = useState(ad.layouts);
  const [duration, setDuration] = useState(Math.round(ad.duration));
  const [all, setAll] = useState(ad.allScreens);
  const [chosen, setChosen] = useState(ad.screens);
  const [asking, setAsking] = useState(false);
  const [part, setPart] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());

  // A replaced file starts from its own default position.
  const file = ad.preview;
  const lastFile = useRef(file);
  useEffect(() => {
    if (file && file !== lastFile.current) {
      setLayouts(ad.layouts);
      setDuration(Math.round(ad.duration));
      lastFile.current = file;
    }
  }, [file, ad]);

  const layout = layouts[shape];
  const change = (next: Partial<Layout>) => setLayouts((l) => ({ ...l, [shape]: { ...l[shape], ...next } }));

  const spread = () => {
    const [a, b] = [...fingers.current.values()];
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const drag = (e: PointerEvent) => {
    const last = fingers.current.get(e.pointerId);
    if (!last || !box.current || !ad.width || !ad.height) return;
    const before = spread();
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (before) return change({ zoom: clamp(layout.zoom * (spread() / before), 1, 4) });
    const frame = FRAME[shape];
    const p = place(frame, { w: ad.width, h: ad.height }, layout);
    const scale = frame.w / box.current.clientWidth;
    const slide = (moved: number, size: number, room: number, at: number) => (Math.abs(size - room) < 2 ? at : clamp(at + (moved * scale * 2) / Math.abs(size - room), -1, 1));
    change({ x: slide(e.clientX - last.x, p.w, frame.w, layout.x), y: slide(e.clientY - last.y, p.h, frame.h, layout.y) });
  };

  const save = async (enabled: boolean) => {
    if (await run(() => saveAd(tenant, ad.id, { title, duration, allScreens: all, screens: chosen, layouts, enabled }))) router.push(`/r/${tenant}/ads`);
  };
  const replace = async (next: File | undefined) => {
    if (!next) return;
    setError('');
    setPart(0);
    try {
      await sendFile(tenant, next, ad.id, setPart);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    }
    setPart(null);
  };

  const wide = shape === 'landscape';
  const ready = ad.status === 'ready';
  return (
    <>
      <Head title={isNew ? 'Fit to screen' : 'Edit ad'} back={`/r/${tenant}/ads`}>
        <button type="button" className="icon-btn" style={{ color: 'var(--red)' }} aria-label="Delete ad" onClick={() => setAsking(true)}><Icon name="trash" /></button>
      </Head>
      <div className="body">
        <Segment<Orientation> label="Screen shape" value={shape} options={[['landscape', 'Landscape'], ['portrait', 'Portrait']]} onChange={setShape} />
        <div className="stage">
          <div ref={box} style={wide ? { width: 'min(100%, 405px)' } : { height: '100%', aspectRatio: '9 / 16' }}
            onPointerDown={(e) => { fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); e.currentTarget.setPointerCapture(e.pointerId); }}
            onPointerMove={drag} onPointerUp={(e) => fingers.current.delete(e.pointerId)} onPointerCancel={(e) => fingers.current.delete(e.pointerId)}>
            <AdPicture ad={ad} orientation={shape} layout={layout} large alt={ready ? `${title} on a ${shape} screen` : ad.status === 'failed' ? 'This file did not work' : 'Preparing for TV'} />
          </div>
        </div>
        {ad.error && <p className="error">{ad.error}</p>}
        {ready && (
          <>
            <div className="between">
              <label htmlFor="zoom" className="name">Zoom</label>
              <input id="zoom" type="range" min={1} max={4} step={0.02} value={layout.zoom} onChange={(e) => change({ zoom: Number(e.target.value) })} style={{ flex: 1, height: 44, accentColor: 'var(--green)' }} />
              <span className="note">Drag to move</span>
            </div>
            <div className="row">
              <button type="button" className="btn small" onClick={() => change({ fit: layout.fit === 'cover' ? 'contain' : 'cover', zoom: 1, x: 0, y: 0 })}><Icon name="ads" size={18} />{layout.fit === 'cover' ? 'Show all' : 'Fill screen'}</button>
              <button type="button" className="btn small" onClick={() => change({ rotation: ((layout.rotation + 90) % 360) as Layout['rotation'], x: 0, y: 0 })}><Icon name="rotate" size={18} />Rotate</button>
            </div>
            {layout.fit === 'contain' && (
              <div className="field"><span className="label">Behind the picture</span>
                <Segment<Layout['background']> label="Behind the picture" value={layout.background} options={[['blur', 'Blurred'], ['black', 'Black'], ['white', 'White']]} onChange={(background) => change({ background })} />
              </div>
            )}
          </>
        )}
        <label className="btn small pick" style={{ justifyContent: 'center', padding: 8 }}>
          <Icon name="replace" size={18} />{part === null ? 'Replace the file' : `${Math.floor(part * 100)}% uploaded`}
          <input type="file" accept={`${IMAGES},${VIDEOS}`} disabled={part !== null} onChange={(e) => { void replace(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        <div className="field"><label htmlFor="title">Ad name</label><input id="title" className="input" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></div>
        {ad.kind === 'image' && <div className="field"><span className="label">Show for</span><Stepper value={duration} min={5} max={120} step={5} unit={['second', 'seconds']} onChange={setDuration} /></div>}
        <fieldset className="field">
          <legend className="label" style={{ marginBottom: 6 }}>Show on</legend>
          <div className="wrap">
            <label className="check"><input type="checkbox" checked={all} onChange={(e) => { setAll(e.target.checked); if (!e.target.checked) setChosen(screens.map((s) => s.id)); }} />All screens</label>
            {screens.map((s) => (
              <label key={s.id} className="check"><input type="checkbox" checked={all || chosen.includes(s.id)} onChange={(e) => {
                const had = all ? screens.map((x) => x.id) : chosen;
                setAll(false);
                setChosen(e.target.checked ? [...had, s.id] : had.filter((x) => x !== s.id));
              }} />{s.name}</label>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="bar">
        <ErrorLine>{error}</ErrorLine>
        <button type="button" className="btn main" disabled={busy || !ready} onClick={() => save(true)}>{ad.enabled ? 'Save' : 'Save and show on TV'}</button>
        {!ad.enabled && !isNew && <button type="button" className="btn" disabled={busy || !ready} onClick={() => save(false)}>Save, keep it off</button>}
      </div>
      <Sheet open={asking} onClose={() => setAsking(false)} title={`Delete ${ad.title}?`}>
        <p>It leaves every screen now. This cannot be undone.</p>
        <button type="button" className="btn main danger" disabled={busy} onClick={async () => { if (await run(() => deleteAd(tenant, ad.id))) router.replace(`/r/${tenant}/ads`); }}>Delete ad</button>
        <button type="button" className="btn" onClick={() => setAsking(false)}>Keep it</button>
      </Sheet>
    </>
  );
}
