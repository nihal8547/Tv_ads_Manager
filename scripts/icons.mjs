/* Draws the app icons. Run with: node scripts/icons.mjs */
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const art = `<rect x="104" y="136" width="304" height="196" rx="26" fill="#fff"/><path d="M196 376h120" stroke="#fff" stroke-width="26" stroke-linecap="round"/><path d="M226 184l78 50-78 50z" fill="#F6B42C"/>`;
const icon = (rx) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${rx}" fill="#0B5A49"/>${art}</svg>`);
await mkdir('public/icons', { recursive: true });
await sharp(icon(112), { density: 144 }).resize(192).png().toFile('public/icons/icon-192.png');
await sharp(icon(112), { density: 144 }).resize(512).png().toFile('public/icons/icon-512.png');
await sharp(icon(0), { density: 144 }).resize(512).png().toFile('public/icons/icon-maskable-512.png');
await sharp(icon(0), { density: 144 }).resize(180).png().toFile('public/icons/apple-touch-icon.png');

// The Android TV app: its icon, and the wide picture on the TV's home screen.
await mkdir('android/res/mipmap-xhdpi', { recursive: true });
await mkdir('android/res/drawable', { recursive: true });
await sharp(icon(112), { density: 144 }).resize(96).png().toFile('android/res/mipmap-xhdpi/icon.png');
const banner = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="640" height="360" fill="#0B5A49"/><g transform="translate(149 24) scale(.67)">${art}</g></svg>`);
await sharp(banner).resize(320, 180).png().toFile('android/res/drawable/banner.png');
