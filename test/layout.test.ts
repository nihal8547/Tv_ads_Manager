import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanLayout, defaultLayout, FRAME, place } from '@/shared/layout';

test('cover always fills the frame, wherever the picture is moved', () => {
  for (const frame of Object.values(FRAME)) for (const rotation of [0, 90, 180, 270] as const)
    for (const x of [-1, 0, 0.4, 1]) for (const zoom of [1, 2.5]) {
      const p = place(frame, { w: 1200, h: 900 }, { fit: 'cover', zoom, x, y: -x, rotation, background: 'blur' });
      assert.ok(p.left <= 1e-6 && p.top <= 1e-6 && p.left + p.w >= frame.w - 1e-6 && p.top + p.h >= frame.h - 1e-6);
    }
});

test('contain shows the whole picture', () => {
  const p = place(FRAME.portrait, { w: 1600, h: 900 }, { fit: 'contain', zoom: 1, x: 0, y: -1, rotation: 0, background: 'blur' });
  assert.equal(Math.round(p.w), 1080);
  assert.equal(p.left, 0);
  assert.equal(p.top, 0);
});

test('defaults and bad input are safe', () => {
  assert.equal(defaultLayout('landscape', { w: 1920, h: 1080 }).fit, 'cover');
  assert.equal(defaultLayout('portrait', { w: 1920, h: 1080 }).fit, 'contain');
  assert.deepEqual(cleanLayout({ zoom: 99, x: 'nope', rotation: 45, background: 'url(x)' }),
    { fit: 'contain', zoom: 4, x: 0, y: 0, rotation: 0, background: 'blur' });
});
