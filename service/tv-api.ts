import { randomInt } from 'node:crypto';
import { and, eq, isNull, lt, sql } from 'drizzle-orm';
import QRCode from 'qrcode';
import { db } from '@/db';
import { tvDevices } from '@/db/schema';
import { randomToken, sha256 } from '@/server/password';
import { addressOf, cookie, eventStream, isHttps, json, limiter, type Req, type Res } from './http';
import { listenTv, seen, tvPlan } from './hub';

const COOKIE = 'tvads_tv';
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
const newCode = () => Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
const mayRegister = limiter(30, 600_000);

type Device = typeof tvDevices.$inferSelect;

/* The TV keeps its key twice, in a cookie and in its own storage. Either one is
 * enough to come back as the same screen after a restart. The key never expires. */
const setCookie = (req: Req, res: Res, token: string) =>
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/tv; Max-Age=34560000; HttpOnly; SameSite=Lax${isHttps(req) ? '; Secure' : ''}`);

async function find(req: Req): Promise<{ token: string; device: Device } | null> {
  for (const token of [req.headers['x-tv-token'], cookie(req, COOKIE)]) {
    if (typeof token !== 'string' || !token) continue;
    const [device] = await db().select().from(tvDevices).where(eq(tvDevices.tokenHash, sha256(token)));
    if (device) return { token, device };
  }
  return null;
}

async function giveCode(device: Device): Promise<string> {
  if (device.pairCode) return device.pairCode;
  for (let i = 0; i < 5; i++) {
    const code = newCode();
    const done = await db().update(tvDevices).set({ pairCode: code })
      .where(and(eq(tvDevices.id, device.id), sql`NOT EXISTS (SELECT 1 FROM public.tv_devices d WHERE d.pair_code = ${code})`)).returning({ id: tvDevices.id });
    if (done.length) return code;
  }
  throw new Error('No free TV code');
}

/** Changes with the TV page, so TVs that run for weeks load the new one by themselves. */
let VERSION = '';
export const setVersion = (v: string) => void (VERSION = v);

const waitingTvs = new Map<number, (event: string) => void>();
/** A phone connected or disconnected a TV: let that TV look again at once. */
export const wakeDevice = (id: number) => waitingTvs.get(id)?.('changed');

const appUrl = (req: Req) => process.env.APP_URL?.replace(/\/$/, '') || `${isHttps(req) ? 'https' : 'http'}://${req.headers['x-forwarded-host'] || req.headers.host}`;

export async function tvState(req: Req, res: Res) {
  const known = await find(req);
  let token = known?.token;
  let device = known?.device;
  if (!device) {
    if (!mayRegister(addressOf(req))) return json(res, 429, { error: 'Too many new TVs from this address. Wait a few minutes.' });
    token = randomToken();
    [device] = await db().insert(tvDevices).values({ tokenHash: sha256(token) }).returning();
  }
  setCookie(req, res, token!);
  if (device.tenantId && device.screenId) {
    await seen(device.tenantId, device.screenId, device.id);
    const plan = await tvPlan(device.tenantId, device.screenId);
    if (plan) return json(res, 200, { status: 'play', version: VERSION, token, now: Date.now(), ...plan });
    // Its screen was deleted: the TV is free for another one.
    [device] = await db().update(tvDevices).set({ tenantId: null, screenId: null }).where(eq(tvDevices.id, device.id)).returning();
  }
  const code = await giveCode(device);
  await db().update(tvDevices).set({ lastSeen: new Date() }).where(eq(tvDevices.id, device.id));
  const qr = await QRCode.toString(`${appUrl(req)}/connect?code=${code}`, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' });
  json(res, 200, { status: 'connect', version: VERSION, token, now: Date.now(), code, qr, was: device.lastScreenName });
}

export async function tvEvents(req: Req, res: Res) {
  const device = (await find(req))?.device;
  if (!device) return json(res, 401, { error: 'Unknown TV' });
  let stop = () => {};
  const { id, tenantId, screenId } = device;
  const send = eventStream(req, res, () => {
    stop();
    if (waitingTvs.get(id) === send) waitingTvs.delete(id);
  });
  waitingTvs.set(id, send);
  if (tenantId && screenId) stop = listenTv(tenantId, screenId, send);
}

/** Forgets TVs that opened the page once and were never connected. */
export const forgetStrangers = () =>
  db().delete(tvDevices).where(and(isNull(tvDevices.tenantId), isNull(tvDevices.lastScreenName), lt(tvDevices.lastSeen, sql`now() - interval '2 days'`)));
