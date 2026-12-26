/* Makes the app icons from the company logo. Run with: node scripts/icons.mjs */
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const LOGO = 'public/brand/webbea-white.png';
const BLUE = '#071A3D';
const mark = await sharp(LOGO).extract({ left: 0, top: 0, width: 141, height: 84 }).png().toBuffer(); // the W

async function icon(file, size, { round = 0, part = 0.62 } = {}) {
  const w = await sharp(mark).resize(Math.round(size * part), null, { kernel: 'lanczos3' }).png().toBuffer();
  const back = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size * round}" fill="${BLUE}"/></svg>`);
  await sharp(back).composite([{ input: w }]).png().toFile(file);
}

await mkdir('public/icons', { recursive: true });
await icon('public/icons/icon-192.png', 192, { round: 0.22 });
await icon('public/icons/icon-512.png', 512, { round: 0.22 });
await icon('public/icons/icon-maskable-512.png', 512, { part: 0.5 });
await icon('public/icons/apple-touch-icon.png', 180);

// The Android TV app: its icon, and the wide picture on the TV's home screen.
await mkdir('android/res/mipmap-xhdpi', { recursive: true });
await mkdir('android/res/drawable', { recursive: true });
await icon('android/res/mipmap-xhdpi/icon.png', 96, { round: 0.22 });
await sharp({ create: { width: 320, height: 180, channels: 3, background: BLUE } })
  .composite([{ input: await sharp(LOGO).resize(260).png().toBuffer() }]).png().toFile('android/res/drawable/banner.png');
