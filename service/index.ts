import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import pg from 'pg';
import { db, pool } from '@/db';
import { tenants } from '@/db/schema';
import { accessFor, SESSION_COOKIE, userFromToken } from '@/server/session';
import { cookie, eventStream, json, type Req, type Res } from './http';
import { forgetSeen, listenPhone, livePlan, refresh, sweep } from './hub';
import { MEDIA_DIR } from './media';
import { forgetStrangers, setVersion, tvEvents, tvState, wakeDevice } from './tv-api';
import { upload } from './upload';
import { enqueue, tidy } from './worker';

const TV_DIR = path.resolve(process.env.TV_DIR || './service/tv');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4',
};

/** Sends a file, whole or in part. Videos on TVs ask for parts. */
async function sendFile(req: Req, res: Res, file: string, cache: string, extra: Record<string, string> = {}) {
  const info = await fs.stat(file).catch(() => null);
  if (!info?.isFile()) return json(res, 404, { error: 'Not found' });
  const etag = `"${info.size.toString(36)}-${Math.round(info.mtimeMs).toString(36)}"`;
  const headers: Record<string, string | number> = {
    'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff',
    'Cache-Control': cache, ETag: etag, 'Accept-Ranges': 'bytes', ...extra,
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    return void res.end();
  }
  let start = 0;
  let end = info.size - 1;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && (range[1] || range[2])) {
    start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]));
    if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
    if (start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${info.size}` });
      return void res.end();
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
  }
  headers['Content-Length'] = end - start + 1;
  res.writeHead(headers['Content-Range'] ? 206 : 200, headers);
  if (req.method === 'HEAD' || !info.size) return void res.end();
  createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
}

async function handle(req: Req, res: Res) {
  const url = new URL(req.url, 'http://x');
  const at = url.pathname;
  const get = req.method === 'GET' || req.method === 'HEAD';

  if (get && at === '/healthz') {
    await pool().query('SELECT 1');
    return json(res, 200, { ok: true });
  }

  // TVs
  if (get && (at === '/tv' || at === '/tv/')) return sendFile(req, res, path.join(TV_DIR, 'tv.html'), 'no-cache');
  if (get && at === '/tv/state') return tvState(req, res);
  if (get && at === '/tv/events') return tvEvents(req, res);
  const asset = /^\/tv\/([a-z0-9-]+\.(?:js|css|woff2|webmanifest))$/.exec(at);
  if (get && asset) {
    return sendFile(req, res, path.join(TV_DIR, asset[1]), asset[1].endsWith('.woff2') ? 'public, max-age=31536000, immutable' : 'no-cache',
      asset[1] === 'sw.js' ? { 'Service-Worker-Allowed': '/tv' } : {});
  }

  // Finished files. Folder names cannot be guessed and file names change with their content.
  // Uploads and sources are not served: only what the server made itself.
  const media = /^\/media\/(t\d+)\/([0-9a-f-]{36})\/((?:preview|thumb|landscape|portrait(?:90|270)?)-[0-9a-f]+\.(?:webp|jpg|mp4))$/.exec(at);
  if (get && media) return sendFile(req, res, path.join(MEDIA_DIR, media[1], media[2], media[3]), 'public, max-age=31536000, immutable');

  // Phones
  const phone = /^\/api\/(upload|live|live\/events)$/.exec(at);
  if (phone) {
    const user = await userFromToken(cookie(req, SESSION_COOKIE));
    if (!user) return json(res, 401, { error: 'Sign in again.' });
    const access = await accessFor(user, Number(url.searchParams.get('tenant')));
    if (!access) return json(res, 403, { error: 'You cannot open this restaurant.' });
    const tenant = access.tenant.id;
    if (phone[1] === 'upload' && req.method === 'POST') {
      // Browsers do not let another site send this header, so only our own app can upload.
      if (req.headers['x-requested-with'] !== 'tv-ads') return json(res, 403, { error: 'Open the app and try again.' });
      return upload(req, res, tenant, user, Number(url.searchParams.get('replace')) || null);
    }
    if (phone[1] === 'live' && get) return json(res, 200, await livePlan(tenant));
    if (phone[1] === 'live/events' && get) {
      let stop = () => {};
      const send = eventStream(req, res, () => stop());
      stop = listenPhone(tenant, send);
      return;
    }
  }
  json(res, 404, { error: 'Not found' });
}

const server = http.createServer((req, res) => {
  handle(req as Req, res).catch((err) => {
    console.error(`${req.method} ${req.url?.split('?')[0]}:`, err);
    if (!res.headersSent) json(res, 500, { error: 'Something went wrong. Try again.' });
    else res.destroy();
  });
});
server.requestTimeout = 0; // big videos on slow connections take a while
server.headersTimeout = 30_000;

/** Listens for changes made in the app, and reconnects if the database restarts. */
async function listen() {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL, keepAlive: true });
  let ended = false;
  const retry = () => {
    if (ended) return;
    ended = true;
    client.end().catch(() => {});
    setTimeout(listen, 2000);
  };
  client.on('error', retry);
  client.on('end', retry);
  client.on('notification', ({ channel, payload }) => {
    if (channel === 'tenant_changed') {
      refresh(Number(payload)).catch((err) => console.error(err));
      enqueue(Number(payload));
    } else if (channel === 'tv_changed') {
      const { device, tenant, screen } = JSON.parse(payload!) as { device: number; tenant?: number; screen?: number };
      if (tenant && screen) forgetSeen(tenant, screen);
      wakeDevice(device);
    }
  });
  try {
    await client.connect();
    await client.query('LISTEN tenant_changed; LISTEN tv_changed');
    // Catch up on anything missed while not listening.
    for (const { id } of await db().select({ id: tenants.id }).from(tenants)) {
      enqueue(id);
      refresh(id).catch((err) => console.error(err));
    }
  } catch (err) {
    console.error('Waiting for the database:', (err as Error).message);
    retry();
  }
}

const every = (ms: number, work: () => unknown) => setInterval(async () => {
  try {
    await work();
  } catch (err) {
    console.error(err);
  }
}, ms).unref();

await fs.mkdir(MEDIA_DIR, { recursive: true });
const page = createHash('sha256');
for (const name of ['tv.html', 'tv.css', 'tv.js', 'sw.js', 'tv.webmanifest']) page.update(await fs.readFile(path.join(TV_DIR, name)));
setVersion(page.digest('hex').slice(0, 12));
void listen();
every(5000, sweep);
every(3_600_000, async () => {
  await tidy();
  await forgetStrangers();
});
const port = Number(process.env.SERVICE_PORT || 4000);
server.listen(port, () => console.log(`TV service is ready on port ${port}`));

const stop = () => {
  server.closeAllConnections();
  server.close(() => process.exit(0));
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
