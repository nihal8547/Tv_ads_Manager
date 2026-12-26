import { and, asc, eq, gt, sql } from 'drizzle-orm';
import { notifyTenant, withTenant, type Tx } from '@/db';
import { screens, tenants, tvDevices, type Orientation } from '@/db/schema';
import { Problem, text } from './problem';

export type ScreenRow = { id: number; name: string; orientation: Orientation; turn: 0 | 90 | 270; connected: boolean };

export const listScreens = (tenantId: number): Promise<ScreenRow[]> =>
  withTenant(tenantId, (tx) => tx.select({
    id: screens.id, name: screens.name, orientation: screens.orientation, turn: screens.turn, connected: sql<boolean>`${tvDevices.id} IS NOT NULL`,
  }).from(screens).leftJoin(tvDevices, and(eq(tvDevices.tenantId, tenantId), eq(tvDevices.screenId, screens.id))).orderBy(asc(screens.id)));

const tellTv = (tx: Tx, device: number, tenant?: number, screen?: number) =>
  tx.execute(sql`SELECT pg_notify('tv_changed', ${JSON.stringify({ device, tenant, screen })})`);

const cleanCode = (value: unknown) => (typeof value === 'string' ? value.toUpperCase().replace(/[^A-Z0-9]/g, '') : '');

/** Ties the TV that shows this code to a screen. Another TV on that screen is let go. */
async function attach(tx: Tx, tenantId: number, screen: { id: number; name: string }, codeInput: unknown) {
  const code = cleanCode(codeInput);
  if (code.length !== 6) throw new Problem('Enter the 6 letters and numbers on the TV.');
  const [tv] = await tx.select().from(tvDevices)
    .where(and(eq(tvDevices.pairCode, code), gt(tvDevices.lastSeen, sql`now() - interval '3 minutes'`))).for('update');
  if (!tv) throw new Problem('No TV is showing this code. Check the code on the TV and try again.');
  await detach(tx, tenantId, screen, screen.name);
  await tx.update(tvDevices).set({ tenantId, screenId: screen.id, pairCode: null, lastScreenName: screen.name, lastSeen: sql`now()` }).where(eq(tvDevices.id, tv.id));
  await tellTv(tx, tv.id);
}

/** `name` is what the TV offers to reconnect to. */
async function detach(tx: Tx, tenantId: number, screen: { id: number }, name: string | null) {
  const [old] = await tx.update(tvDevices).set({ tenantId: null, screenId: null, lastScreenName: name })
    .where(and(eq(tvDevices.tenantId, tenantId), eq(tvDevices.screenId, screen.id))).returning({ id: tvDevices.id });
  if (old) await tellTv(tx, old.id, tenantId, screen.id);
}

async function find(tx: Tx, id: number) {
  const [screen] = await tx.select().from(screens).where(eq(screens.id, id)).for('update');
  if (!screen) throw new Problem('This screen was deleted.');
  return screen;
}

const taken = async <T,>(work: Promise<T>) => {
  try {
    return await work;
  } catch (err) {
    const e = err as { code?: string; cause?: { code?: string } };
    if (e.code === '23505' || e.cause?.code === '23505') throw new Problem('Another screen already has this name.');
    throw err;
  }
};

/** Creates a named screen. With a code, its TV is connected in the same step. */
export const addScreen = (tenantId: number, input: { name: unknown; orientation: unknown; code?: unknown }) =>
  taken(withTenant(tenantId, async (tx) => {
    const name = text(input.name, 40, 'Give the screen a name.');
    const [{ limit }] = await tx.select({ limit: tenants.screenLimit }).from(tenants).where(eq(tenants.id, tenantId)).for('update');
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(screens);
    if (n >= limit) throw new Problem(`Your plan has ${limit} screens and all are used. Ask for a higher limit, or delete a screen.`);
    const orientation: Orientation = input.orientation === 'portrait' ? 'portrait' : 'landscape';
    // An upright TV still draws its picture sideways, so ads are turned for it.
    const [screen] = await tx.insert(screens).values({ name, orientation, turn: orientation === 'portrait' ? 90 : 0 }).returning();
    if (input.code) await attach(tx, tenantId, screen, input.code);
    await notifyTenant(tenantId, tx);
    return screen.id;
  }));

export const connectScreen = (tenantId: number, id: number, code: unknown) =>
  withTenant(tenantId, async (tx) => {
    await attach(tx, tenantId, await find(tx, id), code);
    await notifyTenant(tenantId, tx);
  });

export const disconnectScreen = (tenantId: number, id: number) =>
  withTenant(tenantId, async (tx) => {
    const screen = await find(tx, id);
    await detach(tx, tenantId, screen, screen.name);
    await notifyTenant(tenantId, tx);
  });

export const updateScreen = (tenantId: number, id: number, change: { name?: unknown; orientation?: unknown; turn?: unknown }) =>
  taken(withTenant(tenantId, async (tx) => {
    const screen = await find(tx, id);
    const name = change.name === undefined ? screen.name : text(change.name, 40, 'Give the screen a name.');
    const orientation = change.orientation === 'landscape' || change.orientation === 'portrait' ? change.orientation : screen.orientation;
    const asked = Number(change.turn);
    const turn = orientation === 'landscape' ? 0
      : change.turn !== undefined && (asked === 0 || asked === 90 || asked === 270) ? asked
        : screen.orientation === 'portrait' ? screen.turn : 90;
    await tx.update(screens).set({ name, orientation, turn }).where(eq(screens.id, id));
    await notifyTenant(tenantId, tx);
  }));

export const deleteScreen = (tenantId: number, id: number) =>
  withTenant(tenantId, async (tx) => {
    await detach(tx, tenantId, await find(tx, id), null);
    await tx.delete(screens).where(eq(screens.id, id));
    await notifyTenant(tenantId, tx);
  });
