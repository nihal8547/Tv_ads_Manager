'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { enableAds, orderAds, updateSettings } from '@/app/actions';
import type { Ad } from '@/server/ads';
import type { ScreenRow } from '@/server/screens';
import type { PlayMode } from '@/shared/schedule';
import { ErrorLine, Segment, Switch, useAct } from './act';
import { AdPicture } from './ad-picture';
import { TvPicture, useLive } from './live';
import { Icon } from './ui';

const seconds = (n: number) => `${Math.round(n)} second${Math.round(n) === 1 ? '' : 's'}`;

function where(ad: Ad, screens: ScreenRow[]) {
  if (ad.status === 'processing') return 'Preparing for TV';
  if (ad.status === 'failed') return ad.error || 'This file did not work';
  if (!ad.enabled) return 'Turned off';
  if (ad.allScreens) return 'All screens';
  return screens.filter((s) => ad.screens.includes(s.id)).map((s) => s.name).join(', ') || 'No screen chosen';
}

export function AdsHome({ tenant, ads, screens, mode }: { tenant: number; ads: Ad[]; screens: ScreenRow[]; mode: PlayMode }) {
  const live = useLive();
  const { error, run } = useAct();
  const [list, setList] = useState(ads);
  const [play, setPlay] = useState(mode);
  const [held, setHeld] = useState<number | null>(null);
  const rows = useRef(new Map<number, HTMLElement>());
  const order = useRef(list);
  order.current = list;
  useEffect(() => { if (held === null) setList(ads); }, [ads, held]);
  useEffect(() => setPlay(mode), [mode]);

  const move = (id: number, to: number) => {
    const from = order.current.findIndex((a) => a.id === id);
    if (to < 0 || to >= order.current.length || to === from) return;
    const next = [...order.current];
    next.splice(to, 0, ...next.splice(from, 1));
    order.current = next;
    setList(next);
  };
  const save = () => run(() => orderAds(tenant, order.current.map((a) => a.id)));
  const drag = (e: PointerEvent, id: number) => {
    const at = order.current.findIndex((a) => a.id === id);
    const box = (i: number) => rows.current.get(order.current[i]?.id)?.getBoundingClientRect();
    const above = box(at - 1);
    const below = box(at + 1);
    if (above && e.clientY < above.top + above.height / 2) move(id, at - 1);
    else if (below && e.clientY > below.top + below.height / 2) move(id, at + 1);
  };

  const connected = live?.filter((s) => s.connected) ?? [];
  const usable = list.filter((a) => a.enabled && a.status === 'ready').length;
  return (
    <>
      {connected.length > 0 && (
        <section className="tvs" aria-label="On the screens now">
          {connected.map((s) => (
            <figure key={s.id}>
              <TvPicture ad={s.online ? ads.find((a) => a.id === s.now) : undefined} orientation={s.orientation} height={s.orientation === 'landscape' ? 67 : 90} quiet={!s.online ? 'TV is off' : s.showName ? 'Your name' : 'Black'} />
              <figcaption>{s.name}</figcaption>
            </figure>
          ))}
        </section>
      )}
      {list.length > 1 && (
        <Segment<PlayMode> label="Play order" value={play} options={[['shuffle', 'Shuffle'], ['order', 'In order']]} onChange={(v) => {
          setPlay(v);
          void run(() => updateSettings(tenant, { playMode: v }));
        }} />
      )}
      <ErrorLine>{error}</ErrorLine>
      {connected.length > usable && usable > 0 && <p className="note">You have more screens than ads that are on. Spare screens {connected[0].showName ? 'show your restaurant name' : 'stay black'}.</p>}
      {list.map((ad, i) => (
        <div key={ad.id} ref={(el) => { if (el) rows.current.set(ad.id, el); else rows.current.delete(ad.id); }} className={held === ad.id ? 'card ad-row held' : 'card ad-row'}>
          <button type="button" className="grip" aria-label={`Move ${ad.title}. Place ${i + 1} of ${list.length}. Use the arrow keys.`}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setHeld(ad.id); }}
            onPointerMove={(e) => held === ad.id && drag(e, ad.id)}
            onPointerUp={() => { void save().finally(() => setHeld(null)); }}
            onPointerCancel={() => setHeld(null)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
              e.preventDefault();
              move(ad.id, i + (e.key === 'ArrowUp' ? -1 : 1));
              void save();
            }}>
            <Icon name="grip" size={20} />
          </button>
          <Link href={`/r/${tenant}/ads/${ad.id}`}>
            <div className={ad.enabled ? 'thumb' : 'thumb dim'}><AdPicture ad={ad} orientation="landscape" alt={ad.status === 'failed' ? 'Failed' : ''} /></div>
            <div className="grow">
              <div className="name">{ad.title}</div>
              <div className="note">{ad.kind === 'video' ? 'Video' : 'Image'}, {seconds(ad.duration)}<br />{where(ad, screens)}</div>
            </div>
          </Link>
          <Switch label={`Show ${ad.title}`} checked={ad.enabled} disabled={ad.status !== 'ready'} onChange={(on) => {
            setList((l) => l.map((a) => (a.id === ad.id ? { ...a, enabled: on } : a)));
            void run(() => enableAds(tenant, [ad.id], on)).then((ok) => { if (!ok) setList(ads); });
          }} />
        </div>
      ))}
    </>
  );
}
