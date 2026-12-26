/**
 * Decides which ad plays on which screen, and when.
 *
 * The rule: no ad is on two screens of a restaurant at the same moment (unless
 * allowRepeat is on). Every screen gets the same window [from, until), so a TV that
 * loses the internet can loop its own part and the rule still holds.
 */
export type Entry = [start: number, end: number, ad: number | null];
export type Schedule = { from: number; until: number; screens: Record<number, Entry[]> };
export type PlayMode = 'shuffle' | 'order';
export type ScheduleAd = { id: number; seconds: number; screens: Set<number> };

export function buildSchedule(input: {
  screens: number[];
  /** In list order. `screens` holds the screens this ad may play on. */
  ads: ScheduleAd[];
  now: number;
  length?: number;
  mode?: PlayMode;
  allowRepeat?: boolean;
  /** What is on right now; it stays until its own end when still allowed. */
  playing?: Map<number, Entry>;
  /** "screen:ad" to when that ad last started there. Updated here. */
  history?: Map<string, number>;
  random?: () => number;
}): Schedule {
  const { screens, ads, now, length = 3_600_000, mode = 'shuffle', allowRepeat = false,
    playing = new Map(), history = new Map(), random = Math.random } = input;
  const until = now + length;
  const out: Record<number, Entry[]> = {};
  if (!screens.length) return { from: now, until, screens: out };

  const seconds = new Map(ads.map((a) => [a.id, a.seconds]));
  const index = new Map(ads.map((a, i) => [a.id, i]));
  const allowed = new Map(screens.map((s) => [s, ads.filter((a) => a.screens.has(s)).map((a) => a.id)]));
  const lengthOf = (ad: number) => Math.max(1000, Math.round(seconds.get(ad)! * 1000));
  const state = new Map<number, { ad: number | null; end: number }>();
  const lastIndex = new Map<number, number>();
  const taken = new Set<number>();
  const waited = new Map<number, number>();

  for (const s of screens) {
    out[s] = [];
    const p = playing.get(s);
    const ad = p?.[2];
    if (ad != null && index.has(ad)) lastIndex.set(s, index.get(ad)!);
    if (p && ad != null && p[1] > now && allowed.get(s)!.includes(ad) && (allowRepeat || !taken.has(ad))) {
      taken.add(ad);
      // An ad that was alone is one long entry: let only its current round finish.
      const round = lengthOf(ad);
      const end = Math.min(p[1], p[0] + Math.max(1, Math.ceil((now - p[0]) / round)) * round);
      out[s].push([p[0], end, ad]);
      state.set(s, { ad, end });
    } else state.set(s, { ad: null, end: now });
  }

  const put = (s: number, ad: number | null, start: number, end: number) => {
    const last = out[s][out[s].length - 1];
    if (last && last[2] === ad && last[1] === start) last[1] = end;
    else {
      out[s].push([start, end, ad]);
      if (ad != null) {
        history.set(`${s}:${ad}`, start);
        lastIndex.set(s, index.get(ad)!);
      }
    }
    state.set(s, { ad, end });
  };

  const mix = (list: number[]) => list.map((id) => [random(), id]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  /** This screen's ads, best next choice first. */
  const ranked = (s: number): number[] => {
    const list = allowed.get(s)!;
    if (mode === 'order') {
      const from = lastIndex.get(s) ?? screens.indexOf(s) - 1;
      const step = (id: number) => (((index.get(id)! - from - 1) % ads.length) + ads.length) % ads.length;
      return [...list].sort((a, b) => step(a) - step(b));
    }
    // Shuffle: every ad gets its turn, in an order that keeps changing. Ads this screen
    // has not shown yet come first, so a new upload appears at the next change.
    const seen = (id: number) => history.get(`${s}:${id}`);
    const fresh = mix(list.filter((id) => seen(id) === undefined));
    const old = list.filter((id) => seen(id) !== undefined).sort((a, b) => seen(a)! - seen(b)!);
    const half = Math.ceil(old.length / 2);
    return [...fresh, ...mix(old.slice(0, half)), ...old.slice(half)];
  };

  for (;;) {
    const t = Math.min(...screens.map((s) => state.get(s)!.end));
    if (t >= until) break;
    const free = screens.filter((s) => state.get(s)!.end <= t);
    const busy = screens.filter((s) => state.get(s)!.end > t);
    const onAir = new Set(busy.map((s) => state.get(s)!.ad));
    const current = (s: number) => state.get(s)!.ad;
    // The screen that waited last picks first, so waiting goes round fairly.
    free.sort((a, b) => (waited.get(b) ?? 0) - (waited.get(a) ?? 0));

    // Matching: as many screens as possible get an ad, all of them different.
    const choices = new Map(free.map((s) => [s, ranked(s).filter((id) => !onAir.has(id))]));
    const owner = new Map<number, number>();
    const match = (s: number, edges: (s: number) => number[], tried: Set<number>): boolean => {
      for (const id of edges(s)) {
        if (tried.has(id)) continue;
        tried.add(id);
        const holder = owner.get(id);
        if (holder === undefined || match(holder, edges, tried)) {
          owner.set(id, s);
          return true;
        }
      }
      return false;
    };
    const fresh = (s: number) => choices.get(s)!.filter((id) => id !== current(s));
    const any = (s: number) => [...fresh(s), ...choices.get(s)!.filter((id) => id === current(s))];
    const left = free.filter((s) => !match(s, fresh, new Set())); // first try to give everyone something new
    for (const s of left) match(s, any, new Set());

    const pick = new Map([...owner].map(([id, s]) => [s, id]));
    const nextChange = busy.length ? Math.min(...busy.map((s) => state.get(s)!.end)) : Infinity;
    const waiting: number[] = [];
    for (const s of free) {
      let id = pick.get(s);
      if (id === undefined && allowRepeat) id = ranked(s)[0];
      if (id === undefined) {
        waiting.push(s);
        waited.set(s, t);
      }
      else if (id === current(s)) put(s, id, t, Math.min(t + lengthOf(id), Math.max(nextChange, t + 1000))); // hold until something new is free
      else put(s, id, t, t + lengthOf(id));
    }
    const ends = screens.filter((s) => !waiting.includes(s)).map((s) => state.get(s)!.end);
    for (const s of waiting) put(s, null, t, ends.length ? Math.min(...ends) : until);
  }

  for (const s of screens) {
    const last = out[s][out[s].length - 1];
    last[1] = Math.min(last[1], until);
  }
  return { from: now, until, screens: out };
}

/** The entry on a screen at time t. After the window ends, it loops. */
export function entryAt(schedule: Pick<Schedule, 'from' | 'until'>, entries: Entry[] | undefined, t: number): Entry | null {
  if (!entries) return null;
  const span = schedule.until - schedule.from;
  if (t >= schedule.until) t = schedule.from + ((t - schedule.from) % span);
  return entries.find((e) => e[0] <= t && t < e[1]) ?? null;
}
