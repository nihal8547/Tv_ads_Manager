/** Something the person can fix, worded for them. Everything else stays in the server log. */
export class Problem extends Error {}

export const text = (value: unknown, max: number, missing: string) => {
  const v = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
  if (!v) throw new Problem(missing);
  return v;
};
export const emailOf = (value: unknown) => {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (v.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new Problem('Enter a correct email address.');
  return v;
};
export const whole = (value: unknown, lo: number, hi: number) => {
  const v = Math.round(Number(value));
  if (!Number.isFinite(v)) throw new Problem('Enter a number.');
  return Math.min(hi, Math.max(lo, v));
};
