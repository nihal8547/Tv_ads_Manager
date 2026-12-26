import type { IncomingMessage, ServerResponse } from 'node:http';

export type Req = IncomingMessage & { url: string };
export type Res = ServerResponse;

export function cookie(req: Req, name: string) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

export function json(res: Res, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

/** The visitor's address. The proxy in front adds it as the last entry. */
export const addressOf = (req: Req) =>
  String(req.headers['x-forwarded-for'] || '').split(',').pop()!.trim() || req.socket.remoteAddress || 'unknown';

export const isHttps = (req: Req) => String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';

/** Opens a stream of small "something changed" messages. */
export function eventStream(req: Req, res: Res, onClose: () => void) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
    Connection: 'keep-alive',
  });
  res.write('retry: 3000\n\n');
  const beat = setInterval(() => res.write(': still here\n\n'), 20_000);
  req.on('close', () => {
    clearInterval(beat);
    onClose();
  });
  return (event: string) => res.write(`event: ${event}\ndata: 1\n\n`);
}

/** At most `max` calls per key in each window. */
export function limiter(max: number, windowMs: number) {
  const seen = new Map<string, { n: number; until: number }>();
  setInterval(() => {
    const now = Date.now();
    for (const [key, v] of seen) if (v.until < now) seen.delete(key);
  }, windowMs).unref();
  return (key: string) => {
    const now = Date.now();
    let v = seen.get(key);
    if (!v || v.until < now) seen.set(key, (v = { n: 0, until: now + windowMs }));
    return ++v.n <= max;
  };
}
