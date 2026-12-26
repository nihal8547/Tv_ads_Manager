'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { enableAds } from '@/app/actions';
import type { Ad } from '@/server/ads';
import { ErrorLine, useAct } from './act';
import { AdPicture } from './ad-picture';
import { Icon } from './ui';

/* iPhones turn HEIC photos into JPG by themselves when only these are asked for. */
export const IMAGES = 'image/jpeg,image/png,image/webp,image/gif';
export const VIDEOS = 'video/mp4,video/quicktime,video/webm,video/*';

export function sendFile(tenant: number, file: File, replace: number | null, onProgress: (part: number) => void): Promise<number> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', `/api/upload?tenant=${tenant}${replace ? `&replace=${replace}` : ''}`);
    x.setRequestHeader('X-Requested-With', 'tv-ads');
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => {
      let answer: { id?: number; error?: string } = {};
      try { answer = JSON.parse(x.responseText); } catch { /* a page from the proxy */ }
      if (x.status === 201 && answer.id) resolve(answer.id);
      else reject(new Error(answer.error || (x.status === 413 ? 'This file is too big.' : 'The upload did not finish. Try again.')));
    };
    x.onerror = () => reject(new Error('The upload stopped. Check your internet and try again.'));
    const form = new FormData();
    form.append('file', file);
    x.send(form);
  });
}

type Item = { key: number; file: File; part: number; id?: number; error?: string };
let nextKey = 1;

export function Uploader({ tenant, ads }: { tenant: number; ads: Ad[] }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const { busy, error, run } = useAct();
  const queue = useRef<Item[]>([]);
  const working = useRef(false);
  const set = (key: number, change: Partial<Item>) => setItems((l) => l.map((i) => (i.key === key ? { ...i, ...change } : i)));

  const work = async () => {
    if (working.current) return;
    working.current = true;
    for (let item = queue.current.shift(); item; item = queue.current.shift()) {
      const { key, file } = item;
      try {
        set(key, { part: 1, id: await sendFile(tenant, file, null, (part) => set(key, { part })) });
        router.refresh();
      } catch (err) {
        set(key, { error: (err as Error).message });
      }
    }
    working.current = false;
  };
  const add = (files: FileList | null) => {
    const more = [...(files ?? [])].map((file) => ({ key: nextKey++, file, part: 0 }));
    setItems((l) => [...l, ...more]);
    queue.current.push(...more);
    void work();
  };

  const uploading = items.some((i) => !i.id && !i.error);
  useEffect(() => {
    if (!uploading) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [uploading]);

  const made = items.filter((i) => i.id).map((i) => ({ item: i, ad: ads.find((a) => a.id === i.id) }));
  const ready = made.filter((m) => m.ad?.status === 'ready');
  const waiting = uploading || made.some((m) => !m.ad || m.ad.status === 'processing');
  return (
    <>
      <div className="body">
        <label className="card pick"><span className="blob"><Icon name="ads" size={26} /></span><span className="grow"><span className="name big">Choose images</span><br /><span className="note">JPG or PNG from your phone</span></span>
          <input type="file" accept={IMAGES} multiple onChange={(e) => { add(e.target.files); e.target.value = ''; }} /></label>
        <label className="card pick"><span className="blob"><Icon name="video" size={26} /></span><span className="grow"><span className="name big">Choose a video</span><br /><span className="note">MP4 or MOV, up to 5 minutes. It plays without sound.</span></span>
          <input type="file" accept={VIDEOS} onChange={(e) => { add(e.target.files); e.target.value = ''; }} /></label>
        {items.length > 0 && <h2 style={{ margin: '12px 4px 0' }}>Your files</h2>}
        {items.map((i) => {
          const ad = ads.find((a) => a.id === i.id);
          const words = i.error ?? ad?.error ?? (ad?.status === 'ready' ? 'Ready. Tap to fit it to the screen.'
            : i.id ? (i.file.type.startsWith('video') ? 'Preparing the video for TV' : 'Preparing the picture for TV') : i.part ? `${Math.floor(i.part * 100)}% uploaded` : 'Waiting');
          const row = (
            <>
              <div className="thumb" style={{ width: 96 }}>{ad?.status === 'ready' ? <AdPicture ad={ad} orientation="landscape" /> : <div className="frame quiet" style={{ aspectRatio: '16 / 9' }}><div className="name-card">{i.error || ad?.error ? 'Failed' : ''}</div></div>}</div>
              <div className="grow">
                <div className="name">{ad?.title ?? i.file.name}</div>
                {!i.id && !i.error && <div className="progress" role="progressbar" aria-label={`Upload of ${i.file.name}`} aria-valuenow={Math.floor(i.part * 100)} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${i.part * 100}%` }} /></div>}
                <div className="note" aria-live="polite">{words}</div>
              </div>
            </>
          );
          return ad?.status === 'ready'
            ? <Link key={i.key} className="card item" href={`/r/${tenant}/ads/${ad.id}?new=1`}>{row}<Icon name="next" size={20} /></Link>
            : <div key={i.key} className="card item">{row}</div>;
        })}
        <ErrorLine>{error}</ErrorLine>
      </div>
      {items.length > 0 && (
        <div className="bar">
          {ready.length === 1 && !waiting
            ? <Link className="btn main" href={`/r/${tenant}/ads/${ready[0].ad!.id}?new=1`}>Next: fit to screen</Link>
            : (
              <button type="button" className="btn main" disabled={busy || waiting || !ready.length} onClick={async () => {
                if (await run(() => enableAds(tenant, ready.map((m) => m.ad!.id), true))) router.push(`/r/${tenant}/ads`);
              }}>{waiting ? 'Getting your files ready' : `Show all ${ready.length || ''} on TV`}</button>
            )}
        </div>
      )}
    </>
  );
}
