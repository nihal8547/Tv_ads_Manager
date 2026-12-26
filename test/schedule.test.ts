import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSchedule, entryAt, type Entry, type ScheduleAd } from '@/shared/schedule';

const NOW = 1_000_000;
const all = new Set([1, 2, 3, 4, 5]);
const ad = (id: number, seconds = 10, screens = all): ScheduleAd => ({ id, seconds, screens });

function clashes(screens: Record<number, Entry[]>) {
  const lists = Object.values(screens);
  for (let i = 0; i < lists.length; i++)
    for (let j = i + 1; j < lists.length; j++)
      for (const a of lists[i]) for (const b of lists[j])
        if (a[2] != null && a[2] === b[2] && a[0] < b[1] && b[0] < a[1]) return [a, b];
  return null;
}
function covers(s: ReturnType<typeof buildSchedule>) {
  for (const list of Object.values(s.screens)) {
    assert.ok(list[0][0] <= s.from);
    assert.equal(list.at(-1)![1], s.until);
    list.slice(1).forEach((e, i) => assert.equal(e[0], list[i][1]));
  }
}

test('no ad is ever on two screens at once, whatever the mix', () => {
  let seed = 1;
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  for (let round = 0; round < 150; round++) {
    const screens = [1, 2, 3, 4, 5].slice(0, 1 + Math.floor(random() * 5));
    const ads = Array.from({ length: Math.floor(random() * 8) }, (_, i) =>
      ad(i + 1, 3 + random() * 60, random() < 0.5 ? all : new Set(screens.filter(() => random() < 0.6))));
    const s = buildSchedule({ screens, ads, now: NOW, length: 600_000, mode: round % 2 ? 'order' : 'shuffle', random });
    assert.equal(clashes(s.screens), null);
    covers(s);
    for (const id of screens) for (const e of s.screens[id]) if (e[2] != null) assert.ok(ads.find((a) => a.id === e[2])!.screens.has(id));
  }
});

test('three ads on three screens keep changing places', () => {
  const s = buildSchedule({ screens: [1, 2, 3], ads: [ad(1), ad(2), ad(3)], now: NOW, length: 120_000 });
  for (const list of Object.values(s.screens)) {
    assert.equal(new Set(list.map((e) => e[2])).size, 3);
    assert.ok(list.every((e) => e[2] != null && e[1] - e[0] === 10_000));
  }
});

test('too few ads: spare screens wait their turn, or repeat when allowed', () => {
  const input = { screens: [1, 2, 3], ads: [ad(1), ad(2)], now: NOW, length: 120_000 };
  const strict = buildSchedule(input);
  assert.equal(clashes(strict.screens), null);
  for (const list of Object.values(strict.screens)) assert.ok(list.some((e) => e[2] != null) && list.some((e) => e[2] == null));
  const repeat = buildSchedule({ ...input, allowRepeat: true });
  assert.ok(Object.values(repeat.screens).flat().every((e) => e[2] != null));
});

test('in order: a single screen follows the list', () => {
  const s = buildSchedule({ screens: [1], ads: [ad(5), ad(3), ad(9)], now: NOW, length: 60_000, mode: 'order' });
  assert.deepEqual(s.screens[1].map((e) => e[2]), [5, 3, 9, 5, 3, 9]);
});

test('a change keeps what is on air and brings a new ad in next', () => {
  const history = new Map<string, number>();
  const first = buildSchedule({ screens: [1], ads: [ad(1), ad(2)], now: NOW, history });
  const at = NOW + 4000;
  const on = entryAt(first, first.screens[1], at)!;
  for (const key of [...history.keys()]) if (history.get(key)! > at) history.set(key, at - 1);
  const next = buildSchedule({ screens: [1], ads: [ad(1), ad(2), ad(3)], now: at, playing: new Map([[1, on]]), history });
  assert.deepEqual(next.screens[1][0], on);
  assert.equal(next.screens[1][1][2], 3);
});

test('an ad that was turned off leaves at once', () => {
  const next = buildSchedule({ screens: [1], ads: [ad(2)], now: NOW, playing: new Map([[1, [NOW - 5000, NOW + 5000, 1]]]) });
  assert.equal(next.screens[1][0][2], 2);
});

test('after the window ends it loops, still without clashes', () => {
  const s = buildSchedule({ screens: [1, 2, 3], ads: [ad(1), ad(2, 25), ad(3), ad(4)], now: NOW, length: 120_000 });
  for (let t = s.until; t < s.until + 240_000; t += 700) {
    const on = [1, 2, 3].map((id) => entryAt(s, s.screens[id], t)?.[2]).filter((x) => x != null);
    assert.equal(new Set(on).size, on.length);
  }
});

test('an ad that was alone gives way to new ads after its current round', () => {
  const one = [{ id: 1, seconds: 10, screens: new Set([1]) }];
  const first = buildSchedule({ screens: [1], ads: one, now: 0 });
  assert.equal(first.screens[1].length, 1);
  const next = buildSchedule({ screens: [1], ads: [...one, { id: 2, seconds: 10, screens: new Set([1]) }], now: 23_000, playing: new Map([[1, first.screens[1][0]]]) });
  assert.deepEqual(next.screens[1][0], [0, 30_000, 1]);
  assert.equal(next.screens[1][1][2], 2);
});
