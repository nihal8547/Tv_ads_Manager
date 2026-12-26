/** One price for one month of the whole restaurant. Null until it is agreed. */
export type Billing = { price: number | null; currency: string; paidUntil: string | null };

/** What a new restaurant pays unless the Super Admin sets another price. */
export const BASIC_PRICE = 99;
export const CURRENCY = 'QAR';
export const TIME_ZONE = 'Asia/Qatar';

export const money = (amount: number, currency: string) =>
  `${currency} ${amount.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 })}`;

/* Days are plain "2026-12-26" text, so no time zone can move them. */
export const dayWords = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The days a payment covers: straight after what is already paid, or from the day of the first payment. */
export function covers(paidUntil: string | null, paidOn: string, months: number) {
  const from = paidUntil ? shift(paidUntil, 1) : paidOn;
  const [y, m, d] = from.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate(); // a month can be shorter than the start day
  const next = new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
  return { from, to: shift(next, -1) };
}

export type PayState = 'none' | 'free' | 'due' | 'soon' | 'paid';
/** `none`: no price set yet. `soon`: 7 days or less are left. */
export function payState(b: Billing, today: string): PayState {
  if (b.price === null) return 'none';
  if (b.price === 0) return 'free';
  if (!b.paidUntil || b.paidUntil < today) return 'due';
  return b.paidUntil < shift(today, 7) ? 'soon' : 'paid';
}
/** The date in Qatar, where payments fall due. */
export const today = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
