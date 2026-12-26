import fs from 'node:fs/promises';
import path from 'node:path';
import { and, asc, eq } from 'drizzle-orm';
import { db, withTenant } from '@/db';
import { creativeLayouts, creatives, renderedFiles, screens, tenants } from '@/db/schema';
import { cleanLayout, defaultLayout, variantFor, type Variant } from '@/shared/layout';
import { refresh, tellPhones } from './hub';
import { FileProblem, ingest, MEDIA_DIR, render, renderKey } from './media';

export const folderOf = (tenant: number, folder: string) => path.join(MEDIA_DIR, `t${tenant}`, folder);

/* The database says what files should exist; this works through what is missing.
 * Nothing is lost if the service stops half way: it simply looks again. */
const queue = new Set<number>();
let working = false;

export function enqueue(tenant: number) {
  queue.add(tenant);
  if (!working) void drain();
}

async function drain() {
  working = true;
  while (queue.size) {
    const [tenant] = queue;
    queue.delete(tenant);
    try {
      // One piece of work at a time, then the next tenant's turn.
      if (await step(tenant)) queue.add(tenant);
    } catch (err) {
      console.error(`Preparing files for tenant ${tenant}:`, err);
      setTimeout(() => enqueue(tenant), 30_000).unref();
    }
  }
  working = false;
}

async function step(tenant: number): Promise<boolean> {
  const data = await withTenant(tenant, async (tx) => ({
    ads: await tx.select().from(creatives).orderBy(asc(creatives.kind), asc(creatives.id)), // pictures first: they are quick
    layouts: await tx.select().from(creativeLayouts),
    screens: await tx.select().from(screens),
    files: await tx.select().from(renderedFiles),
  }));

  const waiting = data.ads.find((ad) => ad.status === 'processing');
  if (waiting) {
    const same = and(eq(creatives.id, waiting.id), eq(creatives.sourceRev, waiting.sourceRev));
    try {
      const got = await ingest(folderOf(tenant, waiting.folder), waiting.source!, waiting.kind, waiting.sourceRev);
      await withTenant(tenant, async (tx) => {
        const done = await tx.update(creatives).set({
          status: 'ready', error: null, source: got.source, width: got.width, height: got.height,
          ...(got.seconds ? { duration: got.seconds } : {}),
        }).where(same).returning({ id: creatives.id });
        if (!done.length) return;
        for (const orientation of ['landscape', 'portrait'] as const) {
          await tx.insert(creativeLayouts)
            .values({ creativeId: waiting.id, orientation, ...defaultLayout(orientation, { w: got.width, h: got.height }) })
            .onConflictDoUpdate({ target: [creativeLayouts.creativeId, creativeLayouts.orientation], set: defaultLayout(orientation, { w: got.width, h: got.height }) });
        }
      });
    } catch (err) {
      if (!(err instanceof FileProblem)) console.error(`Ad ${waiting.id} of tenant ${tenant}:`, err);
      const error = err instanceof FileProblem ? err.message : 'This file could not be prepared. Try uploading it again.';
      await withTenant(tenant, (tx) => tx.update(creatives).set({ status: 'failed', error }).where(same));
    }
    tellPhones(tenant);
    return true;
  }

  const variants = new Set<Variant>(data.screens.map(variantFor));
  for (const ad of data.ads) {
    if (ad.status !== 'ready' || !ad.source || !ad.width || !ad.height) continue;
    for (const variant of variants) {
      const orientation = variant === 'landscape' ? 'landscape' : 'portrait';
      const layout = cleanLayout(data.layouts.find((l) => l.creativeId === ad.id && l.orientation === orientation));
      const key = renderKey(ad.sourceRev, layout, variant);
      const have = data.files.find((f) => f.creativeId === ad.id && f.variant === variant);
      if (have?.renderKey === key) continue;
      try {
        const file = await render(folderOf(tenant, ad.folder), { kind: ad.kind, source: ad.source, width: ad.width, height: ad.height, rev: ad.sourceRev }, layout, variant);
        // The ad may have been deleted while its file was being made.
        await withTenant(tenant, async (tx) => {
          const [still] = await tx.select({ id: creatives.id }).from(creatives).where(eq(creatives.id, ad.id)).for('key share');
          if (still) await tx.insert(renderedFiles).values({ creativeId: ad.id, variant, renderKey: key, file })
            .onConflictDoUpdate({ target: [renderedFiles.creativeId, renderedFiles.variant], set: { renderKey: key, file } });
        });
        await refresh(tenant);
      } catch (err) {
        console.error(`Ad ${ad.id} of tenant ${tenant}, ${variant}:`, err);
        await withTenant(tenant, (tx) => tx.update(creatives).set({ status: 'failed', error: 'This file could not be prepared for the TV. Try uploading it again.' }).where(eq(creatives.id, ad.id)));
        tellPhones(tenant);
      }
      return true;
    }
  }
  return false;
}

/** Deletes files nothing points at any more, an hour after they were last needed. */
export async function tidy() {
  const known = await db().select({ id: tenants.id }).from(tenants);
  for (const { id } of known) {
    const root = path.join(MEDIA_DIR, `t${id}`);
    const folders = await fs.readdir(root).catch(() => [] as string[]);
    if (!folders.length) continue;
    const data = await withTenant(id, async (tx) => ({ ads: await tx.select().from(creatives), files: await tx.select().from(renderedFiles) }));
    for (const folder of folders) {
      const ad = data.ads.find((a) => a.folder === folder);
      const keep = new Set(ad ? [ad.source, `preview-${ad.sourceRev}.webp`, `thumb-${ad.sourceRev}.webp`, ...data.files.filter((f) => f.creativeId === ad.id).map((f) => f.file)] : []);
      const dir = path.join(root, folder);
      for (const name of await fs.readdir(dir)) {
        const file = path.join(dir, name);
        const info = await fs.stat(file).catch(() => null);
        if (info && !keep.has(name) && Date.now() - info.mtimeMs > 3_600_000 && Date.now() - info.ctimeMs > 3_600_000) await fs.rm(file, { force: true });
      }
      if (!ad) await fs.rmdir(dir).catch(() => {});
    }
  }
}
