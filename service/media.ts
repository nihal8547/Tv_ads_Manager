import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp, { type OutputInfo } from 'sharp';
import { FRAME, place, type Layout, type Variant } from '@/shared/layout';

export const MEDIA_DIR = path.resolve(process.env.MEDIA_DIR || './data/media');
export const MAX_VIDEO_SECONDS = 300;
const MAX_IMAGE_SIDE = 3840;
const RENDER_VERSION = 1; // raise to have every ad rendered again

sharp.cache(false);
sharp.concurrency(2);

/** A problem with the user's file, worded for them. */
export class FileProblem extends Error {}

function run(command: string, args: string[], seconds: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: seconds * 1000, killSignal: 'SIGKILL' });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err = (err + d).slice(-3000)));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${command} failed: ${err.trim().split('\n').slice(-4).join(' | ')}`))));
  });
}
const ffmpeg = (args: string[], seconds = 1800) =>
  run('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-protocol_whitelist', 'file', ...args], seconds);

type Probe = { width: number; height: number; seconds: number; hdr: boolean; matrix: string };
async function probeVideo(file: string): Promise<Probe> {
  let info: { streams?: Record<string, any>[]; format?: { duration?: string } };
  try {
    info = JSON.parse(await run('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file', '-select_streams', 'v:0', '-show_streams', '-show_format', '-of', 'json', file], 60));
  } catch {
    throw new FileProblem('This video could not be read. Try exporting it again as MP4.');
  }
  const s = info.streams?.[0];
  const seconds = Number(info.format?.duration || s?.duration || 0);
  if (!s?.width || !s.height || !(seconds > 0)) throw new FileProblem('This video could not be read. Try exporting it again as MP4.');
  if (seconds > MAX_VIDEO_SECONDS + 1) throw new FileProblem(`This video is longer than ${MAX_VIDEO_SECONDS / 60} minutes. Trim it and upload it again.`);
  // Phones store upright video sideways with a rotation note. ffmpeg applies it when decoding.
  const turn = Number(s.side_data_list?.find((d: any) => d.rotation !== undefined)?.rotation ?? s.tags?.rotate ?? 0);
  const sideways = Math.abs(turn) % 180 === 90;
  const [n, d] = String(s.sample_aspect_ratio || '1:1').split(':').map(Number);
  const shape = n > 0 && d > 0 ? n / d : 1;
  const w = Math.round(s.width * shape);
  return {
    width: sideways ? s.height : w, height: sideways ? w : s.height, seconds,
    hdr: s.color_transfer === 'smpte2084' || s.color_transfer === 'arib-std-b67',
    // Files that do not name their colours follow the usual rule: small is 601, HD is 709.
    matrix: s.color_space === 'bt709' ? 'bt709' : ['smpte170m', 'bt470bg'].includes(s.color_space) ? 'bt601' : Math.min(s.width, s.height) >= 720 ? 'bt709' : 'bt601',
  };
}

export type Ingested = { source: string; width: number; height: number; seconds: number | null };

/** Turns an upload into a clean source, a preview and a thumbnail. */
export async function ingest(dir: string, upload: string, kind: 'image' | 'video', rev: number): Promise<Ingested> {
  const input = path.join(dir, upload);
  let still: string;
  let result: Ingested;
  if (kind === 'image') {
    const source = `source-${rev}.webp`;
    still = path.join(dir, source);
    let read: string = input;
    const convert = () => sharp(read, { limitInputPixels: 120_000_000 }).rotate()
      .resize(MAX_IMAGE_SIDE, MAX_IMAGE_SIDE, { fit: 'inside', withoutEnlargement: true })
      .toColorspace('srgb').webp({ quality: 95 }).toFile(still);
    let info: OutputInfo;
    try {
      info = await convert();
    } catch {
      // Phone photos in HEIC format need their own reader. A file with several pictures
      // gives several results: the first one is the photo.
      const temp = await fs.mkdtemp(path.join(dir, 'convert-'));
      try {
        await run('heif-convert', [input, path.join(temp, 'photo.png')], 120);
        const made = await fs.readdir(temp);
        read = path.join(temp, ['photo.png', 'photo-1.png'].find((name) => made.includes(name))!);
        info = await convert();
      } catch {
        throw new FileProblem('This picture could not be read. Save it as JPG or PNG and upload it again.');
      } finally {
        await fs.rm(temp, { recursive: true, force: true });
      }
    }
    result = { source, width: info.width, height: info.height, seconds: null };
  } else {
    const p = await probeVideo(input);
    const source = `source-${rev}${path.extname(upload)}`;
    still = path.join(dir, `still-${rev}.png`);
    try {
      await ffmpeg(['-ss', String(Math.min(1, p.seconds / 3)), '-i', input, '-frames:v', '1',
        '-vf', `${p.hdr ? `${TONEMAP},` : ''}scale=${p.width}:${p.height}:in_color_matrix=${p.hdr ? 'bt709' : p.matrix},setsar=1`, still], 120);
    } catch {
      throw new FileProblem('This video could not be read. Try exporting it again as MP4.');
    }
    await fs.rename(input, path.join(dir, source));
    result = { source, width: p.width, height: p.height, seconds: p.seconds };
  }
  const { data } = await sharp(still).resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
  await fs.writeFile(path.join(dir, `preview-${rev}.webp`), data);
  await sharp(data).resize(320, 320, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 75 }).toFile(path.join(dir, `thumb-${rev}.webp`));
  if (kind === 'video') await fs.rm(still, { force: true });
  else await fs.rm(input, { force: true });
  return result;
}

export const renderKey = (rev: number, layout: Layout, variant: Variant) =>
  createHash('sha256').update(JSON.stringify([RENDER_VERSION, rev, layout.fit, layout.zoom, layout.x, layout.y, layout.rotation, layout.background, variant])).digest('hex').slice(0, 16);

const TONEMAP = 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p';
const even = (n: number) => Math.max(2, 2 * Math.round(n / 2));

/** What to cut from the source, and where it lands in the frame. All in whole pixels. */
function cut(frame: { w: number; h: number }, source: { w: number; h: number }, layout: Layout) {
  const p = place(frame, source, layout);
  const left = Math.max(0, p.left), top = Math.max(0, p.top);
  const right = Math.min(frame.w, p.left + p.w), bottom = Math.min(frame.h, p.top + p.h);
  const turned = layout.rotation % 180 !== 0;
  const sw = turned ? source.h : source.w, sh = turned ? source.w : source.h;
  const cx = Math.min(sw - 1, Math.max(0, Math.round((left - p.left) / p.scale)));
  const cy = Math.min(sh - 1, Math.max(0, Math.round((top - p.top) / p.scale)));
  const full = right - left > frame.w - 2 && bottom - top > frame.h - 2;
  const x = full ? 0 : 2 * Math.round(left / 2), y = full ? 0 : 2 * Math.round(top / 2);
  return {
    full, x, y,
    w: full ? frame.w : Math.min(even(right - left), frame.w - x), h: full ? frame.h : Math.min(even(bottom - top), frame.h - y),
    cx, cy,
    cw: Math.max(1, Math.min(sw - cx, Math.round((right - left) / p.scale))),
    ch: Math.max(1, Math.min(sh - cy, Math.round((bottom - top) / p.scale))),
  };
}

const shapeOf = (variant: Variant) => (variant === 'landscape' ? 'landscape' : 'portrait') as 'landscape' | 'portrait';
const turnOf = (variant: Variant) => (variant === 'portrait90' ? 90 : variant === 'portrait270' ? 270 : 0);

/** Makes the finished file a TV plays, exactly the size of its screen. Returns the file name. */
export async function render(dir: string, ad: { kind: 'image' | 'video'; source: string; width: number; height: number; rev: number }, layout: Layout, variant: Variant) {
  const frame = FRAME[shapeOf(variant)];
  const turn = turnOf(variant);
  const c = cut(frame, { w: ad.width, h: ad.height }, layout);
  const input = path.join(dir, ad.source);
  const name = `${variant}-${renderKey(ad.rev, layout, variant)}.${ad.kind === 'image' ? 'jpg' : 'mp4'}`;
  const part = path.join(dir, `part-${name}`);

  if (ad.kind === 'image') {
    const turned = await sharp(input).rotate(layout.rotation).toBuffer();
    const picture = await sharp(turned).extract({ left: c.cx, top: c.cy, width: c.cw, height: c.ch }).resize(c.w, c.h, { fit: 'fill' }).png({ compressionLevel: 1 }).toBuffer();
    const back = layout.background === 'white' ? '#ffffff' : '#000000';
    let canvas = sharp({ create: { width: frame.w, height: frame.h, channels: 3, background: back } });
    if (!c.full && layout.background === 'blur') {
      const small = await sharp(turned).flatten({ background: '#000000' }).resize(Math.round(frame.w / 12), Math.round(frame.h / 12), { fit: 'cover' }).blur(5).modulate({ brightness: 0.7 }).png().toBuffer();
      canvas = sharp(await sharp(small).resize(frame.w, frame.h, { fit: 'fill', kernel: 'cubic' }).removeAlpha().png({ compressionLevel: 1 }).toBuffer());
    }
    const done = await canvas.composite([{ input: picture, left: c.x, top: c.y }]).removeAlpha().png({ compressionLevel: 1 }).toBuffer();
    await sharp(done).rotate(turn).jpeg({ quality: 88, mozjpeg: true }).toFile(part);
  } else {
    const p = await probeVideo(input);
    const spin = { 0: '', 90: ',transpose=clock', 180: ',hflip,vflip', 270: ',transpose=cclock' }[layout.rotation];
    const first = `[0:v]${p.hdr ? `${TONEMAP},` : ''}scale=${ad.width}:${ad.height}:in_color_matrix=${p.hdr ? 'bt709' : p.matrix}:out_color_matrix=bt709:out_range=tv,setsar=1${spin}`;
    const picture = `crop=${c.cw}:${c.ch}:${c.cx}:${c.cy},scale=${c.w}:${c.h}:flags=lanczos,setsar=1`;
    const last = `fps=30${turn ? `,transpose=${turn === 90 ? 'clock' : 'cclock'}` : ''},format=yuv420p[out]`;
    const graph = c.full
      ? `${first},${picture},${last}`
      : layout.background === 'blur'
        ? `${first},split[a][b];[a]scale=${even(frame.w / 12)}:${even(frame.h / 12)}:force_original_aspect_ratio=increase,crop=${even(frame.w / 12)}:${even(frame.h / 12)},gblur=sigma=5,eq=brightness=-0.12,scale=${frame.w}:${frame.h}:flags=bicubic,setsar=1[back];[b]${picture}[front];[back][front]overlay=${c.x}:${c.y},${last}`
        : `${first},${picture},pad=${frame.w}:${frame.h}:${c.x}:${c.y}:color=${layout.background},${last}`;
    await ffmpeg(['-i', input, '-filter_complex', graph, '-map', '[out]', '-an', '-map_metadata', '-1',
      '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-level', '4.1', '-crf', '21', '-maxrate', '8M', '-bufsize', '12M', '-g', '60',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
      '-threads', process.env.VIDEO_THREADS || '2', '-movflags', '+faststart', '-f', 'mp4', part]);
  }
  await fs.rename(part, path.join(dir, name));
  return name;
}
