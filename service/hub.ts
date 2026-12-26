import path from 'node:path';
import { asc, eq } from 'drizzle-orm';
import { db, withTenant } from '@/db';
import { creatives, creativeScreens, renderedFiles, screens, settings, tenants, tvDevices, type Orientation } from '@/db/schema';
import { variantFor, type Variant } from '@/shared/layout';
import { buildSchedule, entryAt, type Entry, type Schedule } from '@/shared/schedule';

const WINDOW = 3_600_000;
/** How long a silent TV keeps its place in the shuffle: it may still be playing saved ads. */
const KEEP_PLACE = 10 * 60_000;
export const ONLINE_FOR = 75_000;

type File = { id: number; variant: Variant; url: string; kind: 'image' | 'video'; seconds: number };
type Screen = { id: number; name: string; orientation: Orientation; turn: number; variant: Variant; connected: boolean };
type TenantState = {
  id: number;
  name: string;
  active: boolean;
  /** Whether a screen without an ad shows the restaurant's name under the company logo. */
  showName: boolean;
  screens: Screen[];
  files: Map<string, File>;
  schedule: Schedule;
  /** Which screens the schedule was built for. */
  inPlay: string;
  history: Map<string, number>;
};

const states = new Map<number, TenantState>();
const loading = new Map<number, Promise<TenantState | null>>();
const again = new Set<number>();
const lastSeen = new Map<string, number>(); // "tenant:screen"
type Send = (event: string) => void;
const tvs = new Map<string, Set<Send>>(); // "tenant:screen"
const phones = new Map<number, Set<Send>>();

const add = <K,>(map: Map<K, Set<Send>>, key: K, send: Send) => {
  if (!map.has(key)) map.set(key, new Set());
  map.get(key)!.add(send);
  return () => {
    map.get(key)?.delete(send);
    if (!map.get(key)?.size) map.delete(key);
  };
};
export const listenTv = (tenant: number, screen: number, send: Send) => add(tvs, `${tenant}:${screen}`, send);
export const listenPhone = (tenant: number, send: Send) => add(phones, tenant, send);

export const tellPhones = (tenant: number) => phones.get(tenant)?.forEach((send) => send('changed'));
const tellTvs = (tenant: number) => {
  for (const [key, sends] of tvs) if (key.startsWith(`${tenant}:`)) sends.forEach((send) => send('changed'));
};

const seenAt = (tenant: number, screen: number) => lastSeen.get(`${tenant}:${screen}`) ?? 0;
export const isOnline = (tenant: number, screen: number) => Date.now() - seenAt(tenant, screen) < ONLINE_FOR;

async function read(id: number): Promise<Omit<TenantState, 'schedule' | 'inPlay' | 'history'> & { plan: (screens: Screen[], old?: TenantState) => Pick<TenantState, 'schedule' | 'inPlay' | 'history'> } | null> {
  const [tenant] = await db().select().from(tenants).where(eq(tenants.id, id));
  if (!tenant) return null;
  const devices = await db().select().from(tvDevices).where(eq(tvDevices.tenantId, id));
  for (const d of devices) {
    const key = `${id}:${d.screenId}`;
    if (!lastSeen.has(key)) lastSeen.set(key, d.lastSeen.getTime());
  }
  const data = await withTenant(id, async (tx) => ({
    settings: (await tx.select().from(settings))[0],
    screens: await tx.select().from(screens).orderBy(asc(screens.id)),
    ads: await tx.select().from(creatives).where(eq(creatives.enabled, true)).orderBy(asc(creatives.position), asc(creatives.id)),
    links: await tx.select().from(creativeScreens),
    files: await tx.select().from(renderedFiles),
  }));
  const list: Screen[] = data.screens.map((s) => ({
    id: s.id, name: s.name, orientation: s.orientation, turn: s.turn, variant: variantFor(s),
    connected: devices.some((d) => d.screenId === s.id),
  }));
  const files = new Map<string, File>();
  for (const ad of data.ads) for (const f of data.files) {
    if (f.creativeId !== ad.id) continue;
    files.set(`${ad.id}:${f.variant}`, { id: ad.id, variant: f.variant as Variant, url: path.posix.join('/media', `t${id}`, ad.folder, f.file), kind: f.file.endsWith('.mp4') ? 'video' : 'image', seconds: ad.duration });
  }
  return {
    id, name: tenant.name, active: tenant.status === 'active', showName: data.settings.showName, screens: list, files,
    plan: (all, old) => {
      const now = Date.now();
      const inPlay = all.filter((s) => s.connected && now - seenAt(id, s.id) < KEEP_PLACE);
      const ads = data.ads.map((ad) => ({
        id: ad.id,
        seconds: ad.duration,
        screens: new Set(inPlay.filter((s) => files.has(`${ad.id}:${s.variant}`)
          && (ad.allScreens || data.links.some((l) => l.creativeId === ad.id && l.screenId === s.id))).map((s) => s.id)),
      })).filter((ad) => ad.screens.size);
      const playing = new Map<number, Entry>();
      const history = new Map<string, number>();
      if (old) {
        for (const s of inPlay) {
          const entry = entryAt(old.schedule, old.schedule.screens[s.id], now);
          if (entry && now < old.schedule.until) playing.set(s.id, entry);
        }
        // Forget plays that were planned but never happened.
        for (const s of inPlay) for (const e of old.schedule.screens[s.id] ?? []) if (e[2] != null && e[0] <= now) history.set(`${s.id}:${e[2]}`, e[0]);
        for (const [key, at] of old.history) if (at <= now && !(history.get(key)! > at)) history.set(key, at);
      }
      const schedule = buildSchedule({
        screens: inPlay.map((s) => s.id), ads, now, length: WINDOW,
        mode: data.settings.playMode, allowRepeat: data.settings.allowRepeat, playing, history,
      });
      return { schedule, history, inPlay: inPlay.map((s) => s.id).join() };
    },
  };
}

/** Reads a tenant again, plans its screens and tells its TVs and phones. */
export function refresh(id: number): Promise<TenantState | null> {
  const busy = loading.get(id);
  if (busy) {
    again.add(id);
    return busy;
  }
  const work = (async () => {
    try {
      let state: TenantState | null = null;
      do {
        again.delete(id);
        const fresh = await read(id);
        if (!fresh) {
          states.delete(id);
          return null;
        }
        const { plan, ...rest } = fresh;
        state = { ...rest, ...plan(rest.screens, states.get(id)) };
        states.set(id, state);
      } while (again.has(id));
      tellTvs(id);
      tellPhones(id);
      return state;
    } finally {
      loading.delete(id);
    }
  })();
  loading.set(id, work);
  return work;
}

async function current(id: number) {
  const state = states.get(id);
  if (!state || loading.has(id) || Date.now() > state.schedule.until) return refresh(id);
  return state;
}

/** Notes that a screen's TV is alive. Plans again if it was not part of the shuffle. */
export async function seen(tenant: number, screen: number, device: number) {
  const key = `${tenant}:${screen}`;
  const before = lastSeen.get(key) ?? 0;
  const now = Date.now();
  lastSeen.set(key, now);
  if (now - before > 25_000 || !before) await db().update(tvDevices).set({ lastSeen: new Date(now) }).where(eq(tvDevices.id, device));
  const state = states.get(tenant);
  if (state && !state.inPlay.split(',').includes(String(screen))) await refresh(tenant);
  else if (now - before >= ONLINE_FOR) tellPhones(tenant);
}
export const forgetSeen = (tenant: number, screen: number) => lastSeen.delete(`${tenant}:${screen}`);

/** Everything one TV needs: its own part of the plan and the files in it. */
export async function tvPlan(tenant: number, screen: number) {
  const state = await current(tenant);
  const s = state?.screens.find((x) => x.id === screen);
  if (!state || !s) return null;
  const entries = state.active ? state.schedule.screens[screen] ?? [] : [];
  const files: Record<number, Pick<File, 'url' | 'kind' | 'seconds'>> = {};
  for (const e of entries) {
    if (e[2] == null || files[e[2]]) continue;
    const f = state.files.get(`${e[2]}:${s.variant}`)!;
    files[e[2]] = { url: f.url, kind: f.kind, seconds: f.seconds };
  }
  return { screen: { name: s.name, orientation: s.orientation, turn: s.turn }, restaurant: state.name, showName: state.showName, from: state.schedule.from, until: state.schedule.until, entries, files };
}

/** What the phone shows as "on the screens now". */
export async function livePlan(tenant: number) {
  const state = await current(tenant);
  if (!state) return null;
  return {
    now: Date.now(), from: state.schedule.from, until: state.schedule.until,
    screens: state.screens.map((s) => ({
      id: s.id, name: s.name, orientation: s.orientation, connected: s.connected, online: s.connected && isOnline(tenant, s.id), showName: state.showName,
      entries: state.active && s.connected ? state.schedule.screens[s.id] ?? [] : [],
    })),
  };
}

/** Every few seconds: plan the next window in time, and notice TVs that went quiet or came back. */
const onlineBefore = new Map<number, string>();
export function sweep() {
  const now = Date.now();
  for (const state of states.values()) {
    const due = state.screens.filter((s) => s.connected && now - seenAt(state.id, s.id) < KEEP_PLACE).map((s) => s.id).join();
    if (due !== state.inPlay || state.schedule.until - now < 300_000) {
      refresh(state.id).catch((err) => console.error(`Tenant ${state.id}:`, err));
      continue;
    }
    const online = state.screens.filter((s) => s.connected && isOnline(state.id, s.id)).map((s) => s.id).join();
    if (onlineBefore.has(state.id) && onlineBefore.get(state.id) !== online) tellPhones(state.id);
    onlineBefore.set(state.id, online);
  }
}
