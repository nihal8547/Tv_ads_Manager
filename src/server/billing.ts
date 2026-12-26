import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { payments, tenants, users } from '@/db/schema';
import { covers, today, type Billing } from '@/shared/billing';
import { Problem, whole } from './problem';
import type { User } from './session';

const amountOf = (value: unknown, words: string) => {
  const n = typeof value === 'string' && value.trim() ? Number(value.trim().replace(/,/g, '')) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > 9_999_999) throw new Problem(words);
  return Math.round(n * 100) / 100;
};

export const billingColumns = {
  price: tenants.price, currency: tenants.currency, paidUntil: tenants.paidUntil,
};
export async function readBilling(tenantId: number): Promise<Billing> {
  const [row] = await db().select(billingColumns).from(tenants).where(eq(tenants.id, tenantId));
  return row;
}

/** An empty price means none is agreed yet. */
export async function setPrice(tenantId: number, input: { price: unknown; currency: unknown }) {
  const price = typeof input.price === 'string' && !input.price.trim() ? null : amountOf(input.price, 'Enter the price as a number.');
  const currency = String(input.currency ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Problem('Enter the currency as 3 letters, like SAR, QAR or INR.');
  const done = await db().update(tenants).set({ price, currency }).where(eq(tenants.id, tenantId)).returning({ id: tenants.id });
  if (!done.length) throw new Problem('This restaurant does not exist.');
}

export const listPayments = (tenantId: number) =>
  db().select({ id: payments.id, amount: payments.amount, currency: payments.currency, paidOn: payments.paidOn, from: payments.coversFrom, to: payments.coversTo, note: payments.note, by: users.name })
    .from(payments).leftJoin(users, eq(users.id, payments.recordedBy)).where(eq(payments.tenantId, tenantId)).orderBy(desc(payments.id));
export type Payment = Awaited<ReturnType<typeof listPayments>>[number];

/** Notes money that was received, and moves "paid until" on. `last` is the newest payment the person saw. */
export async function addPayment(user: User, tenantId: number, input: { amount: unknown; months: unknown; paidOn: unknown; note: unknown; last: unknown }) {
  const amount = amountOf(input.amount, 'Enter the amount as a number.');
  const months = whole(input.months, 1, 36);
  const paidOn = String(input.paidOn ?? '');
  if (!/^\d{4}-\d\d-\d\d$/.test(paidOn) || new Date(`${paidOn}T00:00:00Z`).toJSON()?.slice(0, 10) !== paidOn || paidOn < '2020-01-01') throw new Problem('Choose the day it was paid.');
  if (Date.parse(paidOn) > Date.parse(today()) + 86_400_000) throw new Problem('That day is in the future.');
  return db().transaction(async (tx) => {
    const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).for('update');
    if (!tenant) throw new Problem('This restaurant does not exist.');
    const [newest] = await tx.select({ id: payments.id }).from(payments).where(eq(payments.tenantId, tenantId)).orderBy(desc(payments.id)).limit(1);
    if ((newest?.id ?? 0) !== Number(input.last ?? 0)) throw new Problem('A payment was just recorded. Check the list before you add another.');
    const { from, to } = covers(tenant.paidUntil, paidOn, months);
    await tx.insert(payments).values({
      tenantId, amount, currency: tenant.currency, paidOn, coversFrom: from, coversTo: to, paidUntilBefore: tenant.paidUntil,
      note: String(input.note ?? '').trim().slice(0, 200), recordedBy: user.id,
    });
    await tx.update(tenants).set({ paidUntil: to }).where(eq(tenants.id, tenantId));
    return { amount, currency: tenant.currency, to };
  });
}

/** Takes back the newest payment, for one entered by mistake. */
export async function removePayment(tenantId: number, id: number) {
  await db().transaction(async (tx) => {
    await tx.select().from(tenants).where(eq(tenants.id, tenantId)).for('update');
    const [newest] = await tx.select().from(payments).where(eq(payments.tenantId, tenantId)).orderBy(desc(payments.id)).limit(1);
    if (newest?.id !== id) throw new Problem('Only the newest payment can be removed.');
    await tx.delete(payments).where(and(eq(payments.id, id), eq(payments.tenantId, tenantId)));
    await tx.update(tenants).set({ paidUntil: newest.paidUntilBefore }).where(eq(tenants.id, tenantId));
  });
}
