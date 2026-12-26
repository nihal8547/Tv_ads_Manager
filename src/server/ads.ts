import { asc, eq, inArray, sql } from 'drizzle-orm';
import { notifyTenant, withTenant } from '@/db';
import { creativeLayouts, creatives, creativeScreens, screens, settings, type Orientation } from '@/db/schema';
import { cleanLayout, type Layout } from '@/shared/layout';
import type { PlayMode } from '@/shared/schedule';
import { Problem, text, whole } from './problem';

export type Ad = {
  id: number; title: string; kind: 'image' | 'video'; status: 'processing' | 'ready' | 'failed'; error: string | null;
  width: number | null; height: number | null; duration: number; enabled: boolean; allScreens: boolean; screens: number[];
  thumb: string | null; preview: string | null; layouts: Record<Orientation, Layout>;
};

export const listAds = (tenantId: number): Promise<Ad[]> =>
  withTenant(tenantId, async (tx) => {
    const ads = await tx.select().from(creatives).orderBy(asc(creatives.position), asc(creatives.id));
    const layouts = await tx.select().from(creativeLayouts);
    const links = await tx.select().from(creativeScreens);
    return ads.map((ad) => {
      const base = `/media/t${tenantId}/${ad.folder}`;
      const layout = (o: Orientation) => cleanLayout(layouts.find((l) => l.creativeId === ad.id && l.orientation === o));
      return {
        id: ad.id, title: ad.title, kind: ad.kind, status: ad.status, error: ad.error, width: ad.width, height: ad.height,
        duration: ad.duration, enabled: ad.enabled, allScreens: ad.allScreens, screens: links.filter((l) => l.creativeId === ad.id).map((l) => l.screenId),
        thumb: ad.status === 'ready' ? `${base}/thumb-${ad.sourceRev}.webp` : null,
        preview: ad.status === 'ready' ? `${base}/preview-${ad.sourceRev}.webp` : null,
        layouts: { landscape: layout('landscape'), portrait: layout('portrait') },
      };
    });
  });

export const readSettings = (tenantId: number) =>
  withTenant(tenantId, async (tx) => (await tx.select({ playMode: settings.playMode, allowRepeat: settings.allowRepeat, showName: settings.showName }).from(settings))[0]);

export const updateSettings = (tenantId: number, change: { playMode?: PlayMode; allowRepeat?: boolean; showName?: boolean }) =>
  withTenant(tenantId, async (tx) => {
    await tx.update(settings).set({
      ...(change.playMode ? { playMode: change.playMode === 'order' ? 'order' : 'shuffle' } : {}),
      ...(change.allowRepeat !== undefined ? { allowRepeat: Boolean(change.allowRepeat) } : {}),
      ...(change.showName !== undefined ? { showName: Boolean(change.showName) } : {}),
    });
    await notifyTenant(tenantId, tx);
  });

export type AdChange = { title: unknown; duration: unknown; allScreens: unknown; screens: unknown; layouts: unknown; enabled: unknown };

export const saveAd = (tenantId: number, id: number, change: AdChange) =>
  withTenant(tenantId, async (tx) => {
    const [ad] = await tx.select().from(creatives).where(eq(creatives.id, id)).for('update');
    if (!ad) throw new Problem('This ad was deleted.');
    const allScreens = Boolean(change.allScreens);
    const asked = Array.isArray(change.screens) ? change.screens.map(Number).filter(Number.isSafeInteger) : [];
    const chosen = allScreens || !asked.length ? [] : (await tx.select({ id: screens.id }).from(screens).where(inArray(screens.id, asked))).map((s) => s.id);
    if (!allScreens && !chosen.length) throw new Problem('Choose at least one screen.');
    await tx.update(creatives).set({
      title: text(change.title, 80, 'Give the ad a name.'), allScreens, enabled: Boolean(change.enabled),
      ...(ad.kind === 'image' ? { duration: whole(change.duration, 3, 600) } : {}),
    }).where(eq(creatives.id, id));
    await tx.delete(creativeScreens).where(eq(creativeScreens.creativeId, id));
    if (chosen.length) await tx.insert(creativeScreens).values(chosen.map((screenId) => ({ creativeId: id, screenId })));
    for (const orientation of ['landscape', 'portrait'] as const) {
      const layout = cleanLayout((change.layouts as Record<string, unknown> | undefined)?.[orientation]);
      await tx.insert(creativeLayouts).values({ creativeId: id, orientation, ...layout })
        .onConflictDoUpdate({ target: [creativeLayouts.creativeId, creativeLayouts.orientation], set: layout });
    }
    await notifyTenant(tenantId, tx);
  });

export const enableAds = (tenantId: number, ids: number[], enabled: boolean) =>
  withTenant(tenantId, async (tx) => {
    if (!ids.length) return;
    await tx.update(creatives).set({ enabled }).where(inArray(creatives.id, ids.map(Number)));
    await notifyTenant(tenantId, tx);
  });

/** Puts the ads in this order. Ads missing from the list keep their place at the end. */
export const orderAds = (tenantId: number, ids: number[]) =>
  withTenant(tenantId, async (tx) => {
    const now = await tx.select({ id: creatives.id }).from(creatives).orderBy(asc(creatives.position), asc(creatives.id)).for('update');
    const have = new Set(now.map((a) => a.id));
    const first = [...new Set(ids.map(Number))].filter((id) => have.has(id));
    const all = [...first, ...now.map((a) => a.id).filter((id) => !first.includes(id))];
    if (!all.length) return;
    await tx.execute(sql`UPDATE creatives c SET position = v.at FROM (SELECT * FROM unnest(${sql.param(all)}::int[]) WITH ORDINALITY) AS v(id, at) WHERE c.id = v.id`);
    await notifyTenant(tenantId, tx);
  });

/** Turns one ad on or off for one screen, from that screen's own page. */
export const setAdOnScreen = (tenantId: number, id: number, screenId: number, on: boolean) =>
  withTenant(tenantId, async (tx) => {
    const [ad] = await tx.select().from(creatives).where(eq(creatives.id, id)).for('update');
    if (!ad) throw new Problem('This ad was deleted.');
    const all = (await tx.select({ id: screens.id }).from(screens)).map((s) => s.id);
    if (!all.includes(screenId)) throw new Problem('This screen was deleted.');
    const had = ad.allScreens ? all : (await tx.select().from(creativeScreens).where(eq(creativeScreens.creativeId, id))).map((l) => l.screenId);
    if (ad.allScreens && on) return;
    const next = on ? [...new Set([...had, screenId])] : had.filter((s) => s !== screenId);
    await tx.update(creatives).set({ allScreens: false }).where(eq(creatives.id, id));
    await tx.delete(creativeScreens).where(eq(creativeScreens.creativeId, id));
    if (next.length) await tx.insert(creativeScreens).values(next.map((s) => ({ creativeId: id, screenId: s })));
    await notifyTenant(tenantId, tx);
  });

/** The service removes the files afterwards. */
export const deleteAd = (tenantId: number, id: number) =>
  withTenant(tenantId, async (tx) => {
    await tx.delete(creatives).where(eq(creatives.id, id));
    await notifyTenant(tenantId, tx);
  });
