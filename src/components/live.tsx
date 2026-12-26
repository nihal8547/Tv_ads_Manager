'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Orientation } from '@/db/schema';
import { entryAt, type Entry } from '@/shared/schedule';
import { AdPicture, type Pictured } from './ad-picture';

type LiveScreen = { id: number; name: string; orientation: Orientation; connected: boolean; online: boolean; showName: boolean; entries: Entry[] };
type Plan = { now: number; from: number; until: number; screens: LiveScreen[] };
export type OnScreen = LiveScreen & { now: number | null; next: number | null };
const Live = createContext<OnScreen[] | null>(null);
export const useLive = () => useContext(Live);

/** Follows what the TVs are showing. The server decides; this only reads its plan by the clock. */
export function LiveProvider({ tenant, children }: { tenant: number; children: ReactNode }) {
  const router = useRouter();
  const [plan, setPlan] = useState<(Plan & { ahead: number }) | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const res = await fetch(`/api/live?tenant=${tenant}`);
        if (!res.ok || !alive) return;
        const got = (await res.json()) as Plan;
        setPlan({ ...got, ahead: got.now - Date.now() });
        setNow(got.now);
      } catch { /* the next event or tick tries again */ }
    };
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void load();
        router.refresh();
      }, 250);
    };
    void load();
    const events = new EventSource(`/api/live/events?tenant=${tenant}`);
    events.addEventListener('changed', changed);
    const again = setInterval(load, 60_000);
    const shown = () => document.visibilityState === 'visible' && changed();
    document.addEventListener('visibilitychange', shown);
    return () => {
      alive = false;
      clearTimeout(timer);
      clearInterval(again);
      events.close();
      document.removeEventListener('visibilitychange', shown);
    };
  }, [tenant, router]);

  useEffect(() => {
    if (!plan) return;
    const tick = setInterval(() => setNow(Date.now() + plan.ahead), 500);
    return () => clearInterval(tick);
  }, [plan]);

  const value = plan && plan.screens.map((s) => {
    const entry = entryAt(plan, s.entries, now);
    const i = entry ? s.entries.indexOf(entry) : -1;
    const after = s.entries.slice(i + 1).find((e) => e[2] != null && e[2] !== entry?.[2]);
    return { ...s, now: entry?.[2] ?? null, next: after?.[2] ?? null };
  });
  return <Live value={value}>{children}</Live>;
}

export function TvPicture({ ad, orientation, height, quiet, idle, large }: { ad?: Pictured & { title: string }; orientation: Orientation; height: number; quiet: string; idle?: boolean; large?: boolean }) {
  return (
    <div className="tv" style={{ height, aspectRatio: orientation === 'landscape' ? '16 / 9' : '9 / 16' }}>
      {ad ? <AdPicture ad={ad} orientation={orientation} alt={ad.title} large={large} />
        : idle ? <div className="frame idle" style={{ height: '100%' }}><div className="name-card"><img src="/brand/webbea-white.png" alt="Webbea logo" /></div></div>
        : <div className="frame quiet" style={{ height: '100%' }}><div className="name-card">{quiet}</div></div>}
    </div>
  );
}

export function ScreenStatus({ connected, id }: { connected: boolean; id: number }) {
  const live = useLive()?.find((s) => s.id === id);
  if (!connected) return <span className="chip bad">Not connected</span>;
  if (!live) return <span className="chip off">Checking</span>;
  return live.online ? <span className="chip">On air</span> : <span className="chip off">TV is off</span>;
}
