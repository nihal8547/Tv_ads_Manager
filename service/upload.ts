import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import busboy from 'busboy';
import { eq, sql } from 'drizzle-orm';
import { withTenant } from '@/db';
import { creatives } from '@/db/schema';
import type { User } from '@/server/session';
import { json, type Req, type Res } from './http';
import { tellPhones } from './hub';
import { enqueue, folderOf } from './worker';

const MAX_BYTES = Number(process.env.MAX_UPLOAD_MB || 500) * 1024 * 1024;
const MAX_ADS = 500;

/** Looks at the file itself, not at its name. */
export function kindOf(head: Buffer): { kind: 'image' | 'video'; ext: string } | null {
  const text = (a: number, b: number) => head.subarray(a, b).toString('latin1');
  if (head[0] === 0xff && head[1] === 0xd8) return { kind: 'image', ext: '.jpg' };
  if (text(1, 4) === 'PNG') return { kind: 'image', ext: '.png' };
  if (text(0, 4) === 'GIF8') return { kind: 'image', ext: '.gif' };
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return { kind: 'image', ext: '.webp' };
  if (text(4, 8) === 'ftyp') {
    return /^(heic|heix|heif|hevc|mif1|msf1|avif)/.test(text(8, 12)) ? { kind: 'image', ext: '.heic' } : { kind: 'video', ext: '.mp4' };
  }
  if (['moov', 'mdat', 'wide', 'free'].includes(text(4, 8))) return { kind: 'video', ext: '.mov' };
  if (head.readUInt32BE(0) === 0x1a45dfa3) return { kind: 'video', ext: '.webm' };
  return null;
}

class Refused extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Takes one image or video, straight to disk. `replace` swaps the file of an existing ad. */
export async function upload(req: Req, res: Res, tenant: number, _user: User, replace: number | null) {
  const temp = path.join(folderOf(tenant, 'incoming'), randomUUID());
  await fs.mkdir(path.dirname(temp), { recursive: true });
  try {
    if (Number(req.headers['content-length'] || 0) > MAX_BYTES + 1_000_000) throw new Refused(413, `This file is too big. The limit is ${MAX_BYTES / 1048576} MB.`);
    const name = await receive(req, temp);
    const head = Buffer.alloc(16);
    const handle = await fs.open(temp);
    const { bytesRead } = await handle.read(head, 0, 16, 0);
    await handle.close();
    const type = bytesRead === 16 ? kindOf(head) : null;
    if (!type) throw new Refused(415, 'This file type does not work. Use JPG or PNG for pictures, MP4 or MOV for videos.');
    const id = await withTenant(tenant, async (tx) => {
      if (replace) {
        const [ad] = await tx.select().from(creatives).where(eq(creatives.id, replace)).for('update');
        if (!ad) throw new Refused(404, 'This ad was deleted.');
        const rev = ad.sourceRev + 1;
        const file = `upload-${rev}${type.ext}`;
        await place(temp, folderOf(tenant, ad.folder), file);
        await tx.update(creatives).set({
          kind: type.kind, status: 'processing', error: null, source: file, sourceRev: rev,
          ...(type.kind === 'image' && ad.kind === 'video' ? { duration: 10 } : {}),
        }).where(eq(creatives.id, ad.id));
        return ad.id;
      }
      const [{ n, last }] = await tx.select({ n: sql<number>`count(*)::int`, last: sql<number>`coalesce(max(position), 0)::int` }).from(creatives);
      if (n >= MAX_ADS) throw new Refused(409, `You have ${MAX_ADS} ads, which is the limit. Delete some first.`);
      const folder = randomUUID();
      const file = `upload-1${type.ext}`;
      await place(temp, folderOf(tenant, folder), file);
      const title = path.parse(name).name.replace(/[_-]+/g, ' ').trim().slice(0, 80) || 'New ad';
      const [ad] = await tx.insert(creatives).values({ title, kind: type.kind, folder, source: file, position: last + 1, enabled: false }).returning({ id: creatives.id });
      return ad.id;
    });
    enqueue(tenant);
    tellPhones(tenant);
    json(res, 201, { id });
  } catch (err) {
    req.unpipe();
    req.resume();
    if (!(err instanceof Refused)) console.error('Upload:', err);
    if (!res.headersSent && !res.destroyed) json(res, err instanceof Refused ? err.status : 500, { error: err instanceof Refused ? err.message : 'The upload did not finish. Try again.' });
  } finally {
    await fs.rm(temp, { force: true });
  }
}

async function place(from: string, folder: string, file: string) {
  await fs.mkdir(folder, { recursive: true });
  await fs.rename(from, path.join(folder, file));
}

function receive(req: Req, to: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let parser: busboy.Busboy;
    try {
      parser = busboy({ headers: req.headers, defParamCharset: 'utf8', limits: { files: 1, fields: 5, fileSize: MAX_BYTES } });
    } catch {
      return reject(new Refused(400, 'Choose a file to upload.'));
    }
    let saved: Promise<string> | null = null;
    parser.on('file', (_field, stream, info) => {
      const guard = new Transform({
        transform(chunk, _enc, next) {
          next(null, chunk);
        },
      });
      stream.on('limit', () => guard.destroy(new Refused(413, `This file is too big. The limit is ${MAX_BYTES / 1048576} MB.`)));
      saved = pipeline(stream, guard, createWriteStream(to)).then(() => info.filename || '');
      saved.catch(reject);
    });
    parser.on('error', reject);
    parser.on('close', () => (saved ? saved.then(resolve, reject) : reject(new Refused(400, 'Choose a file to upload.'))));
    req.on('aborted', () => reject(new Refused(400, 'The upload was cancelled.')));
    req.pipe(parser);
  });
}
