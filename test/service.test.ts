/* Runs the real service against a real database. It empties that database first, so it
 * only starts when TEST_DATABASE_URL names one. */
import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import pg from 'pg';
import sharp from 'sharp';

const url = process.env.TEST_DATABASE_URL;
const PORT = 4567;
const BASE = `http://localhost:${PORT}`;
const skip = url ? false : 'set TEST_DATABASE_URL to run this';
let service: ChildProcess;
let dir: string;
type S = {
  accounts: typeof import('../src/server/accounts');
  tenants: typeof import('../src/server/tenants');
  screens: typeof import('../src/server/screens');
  ads: typeof import('../src/server/ads');
  session: typeof import('../src/server/session');
  db: typeof import('../src/db');
};
let s: S;
let a = 0; // two restaurants
let b = 0;
let cookieA = '';
let cookieB = '';

const until = async <T,>(work: () => Promise<T | null | undefined | false>, what: string, ms = 60_000): Promise<T> => {
  const end = Date.now() + ms;
  for (;;) {
    const got = await work().catch(() => null);
    if (got) return got;
    if (Date.now() > end) throw new Error(`Timed out: ${what}`);
    await new Promise((r) => setTimeout(r, 200));
  }
};
const tv = async (token?: string) => (await fetch(`${BASE}/tv/state`, { headers: token ? { 'X-TV-Token': token } : {} })).json() as Promise<any>;
const send = async (tenant: number, file: string, cookie: string, extra = '', headers: Record<string, string> = { 'X-Requested-With': 'tv-ads' }) => {
  const form = new FormData();
  form.append('file', new Blob([await fs.readFile(file)]), path.basename(file));
  return fetch(`${BASE}/api/upload?tenant=${tenant}${extra}`, { method: 'POST', body: form, headers: { ...headers, Cookie: cookie } });
};

before(async () => {
  if (!url) return;
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tvads-'));
  process.env.DATABASE_URL = url;
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  for (const { nspname } of (await client.query(`SELECT nspname FROM pg_namespace WHERE nspname ~ '^tenant_[0-9]+$'`)).rows) await client.query(`DROP SCHEMA "${nspname}" CASCADE`);
  await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await client.end();
  const env = { ...process.env, SUPER_ADMIN_EMAIL: 'owner@example.com', SUPER_ADMIN_PASSWORD: 'test-password', MEDIA_DIR: path.join(dir, 'media'), SERVICE_PORT: String(PORT), APP_URL: 'https://ads.example' };
  execFileSync('npx', ['tsx', 'service/migrate.ts'], { env, stdio: 'inherit' });
  service = spawn('node', ['--import', 'tsx', 'service/index.ts'], { env, stdio: 'inherit' });
  s = {
    accounts: await import('../src/server/accounts'), tenants: await import('../src/server/tenants'), screens: await import('../src/server/screens'),
    ads: await import('../src/server/ads'), session: await import('../src/server/session'), db: await import('../src/db'),
  };
  await until(async () => (await fetch(`${BASE}/healthz`)).ok, 'service start');
  await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#ff0000' } }).jpeg().toFile(path.join(dir, 'Red_wide.jpg'));
  await sharp({ create: { width: 900, height: 1600, channels: 3, background: '#0000ff' } }).png().toFile(path.join(dir, 'blue tall.png'));
  execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=25:duration=4', '-pix_fmt', 'yuv420p', path.join(dir, 'clip.mp4')]);
});
after(async () => {
  service?.kill('SIGTERM');
  if (s) await s.db.pool().end();
  if (dir) await fs.rm(dir, { recursive: true, force: true });
});

test('restaurants, logins and password links', { skip }, async () => {
  const one = await s.tenants.createTenant({ name: 'Al Noor', adminName: 'Noor', adminEmail: 'Noor@Example.com', screenLimit: 3, price: '99' });
  const two = await s.tenants.createTenant({ name: 'Malabar', adminName: 'Mala', adminEmail: 'mala@example.com', screenLimit: 2, price: '120.50' });
  [a, b] = [one.id, two.id];
  const link = 'link' in one.login ? one.login.link! : '';
  assert.match(link, /^http.*\/set-password\//);
  const token = await s.accounts.useLink(link.split('/').pop()!, 'long-enough-1');
  await assert.rejects(s.accounts.useLink(link.split('/').pop()!, 'long-enough-2'), /expired or was already used/);
  cookieA = `tvads_session=${token}`;
  cookieB = `tvads_session=${await s.accounts.useLink(('link' in two.login ? two.login.link! : '').split('/').pop()!, 'long-enough-1')}`;
  const user = (await s.session.userFromToken(token))!;
  assert.equal(user.email, 'noor@example.com');
  assert.ok(await s.session.accessFor(user, a));
  assert.equal(await s.session.accessFor(user, b), null);

  await assert.rejects(s.accounts.signIn('noor@example.com', 'wrong', '1.1.1.1'), /not right/);
  assert.ok(await s.accounts.signIn('noor@example.com', 'long-enough-1', '1.1.1.1'));
  for (let i = 0; i < 10; i++) await assert.rejects(s.accounts.signIn('noor@example.com', 'wrong', '1.1.1.1'));
  await assert.rejects(s.accounts.signIn('noor@example.com', 'long-enough-1', '1.1.1.1'), /Too many/);

  // Adding someone else's admin must not hand out a link to their account.
  const added = await s.accounts.addMember(a, { name: 'Mala', email: 'mala@example.com', role: 'staff' });
  assert.ok('existing' in added);
  const mala = (await s.accounts.members(a)).find((m) => m.email === 'mala@example.com')!;
  await assert.rejects(s.accounts.resetMember(user, a, mala.id), /another restaurant/);
  await s.accounts.removeMember(a, mala.id);
  await assert.rejects(s.accounts.removeMember(a, user.id), /at least one admin/);
  const list = await s.tenants.allTenants();
  assert.deepEqual(list.map((t) => [t.name, t.connected, t.ads, t.admin]), [['Al Noor', 0, 0, 'noor@example.com'], ['Malabar', 0, 0, 'mala@example.com']]);
});

const tokens: string[] = [];
test('a TV connects once by its code and comes back as the same screen', { skip }, async () => {
  const first = await tv();
  assert.equal(first.status, 'connect');
  assert.match(first.code, /^[A-Z2-9]{6}$/);
  assert.equal((await tv(first.token)).code, first.code);
  const hall = await s.screens.addScreen(a, { name: 'Main hall', orientation: 'landscape', code: first.code.toLowerCase() });
  const back = await tv(first.token);
  assert.equal(back.status, 'play');
  assert.equal(back.screen.name, 'Main hall');
  await assert.rejects(s.screens.addScreen(a, { name: 'main HALL', orientation: 'landscape' }), /already has this name/);
  await assert.rejects(s.screens.connectScreen(b, hall, first.code), /deleted/);

  const second = await tv();
  await s.screens.addScreen(a, { name: 'Entrance', orientation: 'portrait', code: second.code });
  assert.equal((await tv(second.token)).screen.turn, 90);
  await s.screens.addScreen(a, { name: 'Counter', orientation: 'landscape' });
  await assert.rejects(s.screens.addScreen(a, { name: 'One more', orientation: 'landscape' }), /3 screens and all are used/);
  tokens.push(first.token, second.token);
});

test('uploads are checked, prepared for each screen, and never clash', { skip, timeout: 120_000 }, async () => {
  assert.equal((await send(a, path.join(dir, 'Red_wide.jpg'), '')).status, 401);
  assert.equal((await send(a, path.join(dir, 'Red_wide.jpg'), cookieB)).status, 403);
  assert.equal((await send(a, path.join(dir, 'Red_wide.jpg'), cookieA, '', {})).status, 403);
  await fs.writeFile(path.join(dir, 'fake.jpg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  assert.equal((await send(a, path.join(dir, 'fake.jpg'), cookieA)).status, 415);
  const ids: number[] = [];
  for (const f of ['Red_wide.jpg', 'blue tall.png', 'clip.mp4']) {
    const res = await send(a, path.join(dir, f), cookieA);
    assert.equal(res.status, 201);
    ids.push((await res.json() as any).id);
  }
  const ads = await until(async () => { const l = await s.ads.listAds(a); return l.every((x) => x.status === 'ready') && l; }, 'files ready');
  assert.deepEqual(ads.map((x) => [x.title, x.kind, x.enabled]), [['Red wide', 'image', false], ['blue tall', 'image', false], ['clip', 'video', false]]);
  assert.equal(Object.keys((await tv(tokens[0])).files).length, 0);
  await s.ads.enableAds(a, ids, true);
  const [hall, door] = await until(async () => {
    const plans = await Promise.all(tokens.map(tv));
    return plans.every((p) => Object.keys(p.files).length === 3) && plans;
  }, 'ads on both TVs', 12_000);
  for (const e of hall.entries) for (const f of door.entries) {
    if (e[2] !== null && e[2] === f[2]) assert.ok(e[1] <= f[0] || f[1] <= e[0], 'same ad on two TVs at once');
  }

  // Finished files have the TV's exact size, also on an upright TV that draws sideways.
  for (const plan of [hall, door]) for (const id of ids) {
    const res = await fetch(BASE + plan.files[id].url);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('cache-control')!, /immutable/);
    const body = Buffer.from(await res.arrayBuffer());
    if (plan.files[id].kind === 'image') {
      const info = await sharp(body).metadata();
      assert.deepEqual([info.width, info.height], [1920, 1080]);
      const { data } = await sharp(body).extract({ left: 958, top: 538, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
      assert.ok(id === ids[0] ? data[0] > 230 && data[2] < 30 : data[2] > 230 && data[0] < 30, `colour ${[...data]}`);
    } else {
      await fs.writeFile(path.join(dir, 'out.mp4'), body);
      const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,pix_fmt', '-of', 'csv=p=0', path.join(dir, 'out.mp4')]).toString().trim();
      assert.equal(out, 'h264,1920,1080,yuv420p');
      const part = await fetch(BASE + plan.files[id].url, { headers: { Range: 'bytes=100-199' } });
      assert.equal(part.status, 206);
      assert.deepEqual(Buffer.from(await part.arrayBuffer()), body.subarray(100, 200));
    }
  }

  // The original upload is private, and paths cannot escape.
  const folder = hall.files[ids[0]].url.split('/').slice(0, 4).join('/');
  assert.equal((await fetch(`${BASE}${folder}/source-1.webp`)).status, 404);
  assert.equal((await fetch(`${BASE}/media/t${a}/../../../../etc/passwd`)).status, 404);
});

test('edits reach the TV, and another restaurant sees none of it', { skip, timeout: 60_000 }, async () => {
  const [ad] = await s.ads.listAds(a);
  const old = (await tv(tokens[0])).files[ad.id].url;
  await s.ads.saveAd(a, ad.id, { title: 'Red', duration: 20, allScreens: true, screens: [], enabled: true, layouts: { ...ad.layouts, landscape: { ...ad.layouts.landscape, zoom: 2 } } });
  await until(async () => (await tv(tokens[0])).files[ad.id].url !== old, 'new file');
  assert.equal((await tv(tokens[0])).showName, true);
  await s.ads.updateSettings(a, { showName: false });
  await until(async () => (await tv(tokens[0])).showName === false, 'name turned off');
  const screens = await s.screens.listScreens(a);
  await s.ads.setAdOnScreen(a, ad.id, screens[0].id, false);
  await until(async () => !(await tv(tokens[0])).files[ad.id], 'ad gone from one TV');
  assert.ok((await tv(tokens[1])).files[ad.id]);
  assert.deepEqual(await s.ads.listAds(b), []);
  assert.deepEqual(await s.screens.listScreens(b), []);
  const ids = (await s.ads.listAds(a)).map((x) => x.id);
  await s.ads.orderAds(a, [ids[2], ids[0]]);
  assert.deepEqual((await s.ads.listAds(a)).map((x) => x.id), [ids[2], ids[0], ids[1]]);
});

test('a lost TV asks to reconnect by name; a suspended restaurant stops', { skip }, async () => {
  const [hall] = await s.screens.listScreens(a);
  await s.screens.disconnectScreen(a, hall.id);
  const lost = await tv(tokens[0]);
  assert.equal(lost.status, 'connect');
  assert.equal(lost.was, 'Main hall');
  await s.screens.connectScreen(a, hall.id, lost.code);
  assert.equal((await tv(tokens[0])).status, 'play');
  await s.tenants.updateTenant(a, { status: 'suspended' });
  await until(async () => (await tv(tokens[0])).entries.length === 0, 'ads stop');
  assert.equal((await fetch(`${BASE}/api/live?tenant=${a}`, { headers: { Cookie: cookieA } })).status, 403);
  await s.tenants.updateTenant(a, { status: 'active' });
  await until(async () => (await tv(tokens[0])).entries.length > 0, 'ads return');
  await s.screens.deleteScreen(a, hall.id);
  const gone = await tv(tokens[0]);
  assert.equal(gone.status, 'connect');
  assert.equal(gone.was, null);
});

test('prices and payments', { skip }, async () => {
  const billing = await import('../src/server/billing');
  const boss = { id: 1, email: '', name: '', isSuperAdmin: true };
  assert.deepEqual(await billing.readBilling(a), { price: 99, currency: 'QAR', paidUntil: null });
  await billing.setPrice(a, { price: '150', currency: 'qar' });
  await assert.rejects(billing.setPrice(a, { price: 'abc', currency: 'QAR' }), /as a number/);
  const pay = (last: number) => billing.addPayment(boss, a, { amount: '150', months: 1, paidOn: '2026-01-10', note: 'Cash', last });
  await pay(0);
  await assert.rejects(pay(0), /just recorded/);
  const [first] = await billing.listPayments(a);
  assert.deepEqual([first.amount, first.currency, first.from, first.to], [150, 'QAR', '2026-01-10', '2026-02-09']);
  await pay(first.id);
  assert.equal((await billing.readBilling(a)).paidUntil, '2026-03-09');
  await assert.rejects(billing.removePayment(a, first.id), /newest/);
  await billing.removePayment(a, (await billing.listPayments(a))[0].id);
  assert.equal((await billing.readBilling(a)).paidUntil, '2026-02-09');
  assert.equal((await billing.readBilling(b)).price, 120.5);
  assert.deepEqual(await billing.listPayments(b), []);
});
