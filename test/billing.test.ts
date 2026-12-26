import assert from 'node:assert/strict';
import { test } from 'node:test';
import { covers, money, payState, today } from '../src/shared/billing';

const base = { price: 50, currency: 'QAR', paidUntil: null };
test('money is easy to read', () => {
  assert.equal(money(1298.5, 'QAR'), 'QAR 1,298.50');
  assert.equal(money(150, 'QAR'), 'QAR 150');
});
test('a payment covers whole months, straight after the last one', () => {
  assert.deepEqual(covers(null, '2026-12-26', 1), { from: '2026-12-26', to: '2027-01-25' });
  assert.deepEqual(covers('2027-01-25', '2027-02-03', 12), { from: '2027-01-26', to: '2028-01-25' });
  assert.deepEqual(covers(null, '2027-01-31', 1), { from: '2027-01-31', to: '2027-02-27' });
});
test('says who has to pay', () => {
  const on = (paidUntil: string | null, price: number | null = 50) => payState({ ...base, price, paidUntil }, '2026-12-26');
  assert.deepEqual([on(null), on('2026-12-25'), on('2026-12-26'), on('2027-01-01'), on('2027-01-02'), on(null, null), on(null, 0)], ['due', 'due', 'soon', 'soon', 'paid', 'none', 'free']);
});
test('the day changes at midnight in Qatar', () => {
  assert.deepEqual([today(new Date('2026-12-26T20:59:00Z')), today(new Date('2026-12-26T21:00:00Z'))], ['2026-12-26', '2026-12-27']);
});
