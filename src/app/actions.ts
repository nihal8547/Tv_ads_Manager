'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { unstable_rethrow } from 'next/navigation';
import * as accounts from '@/server/accounts';
import * as ads from '@/server/ads';
import * as billing from '@/server/billing';
import { money } from '@/shared/billing';
import { address, endSession, requireSuper, requireTenant, requireUser, sessionToken, startSession } from '@/server/auth';
import { Problem } from '@/server/problem';
import * as screens from '@/server/screens';
import * as tenants from '@/server/tenants';

/* Everything the phone can change goes through here. Each action checks who is asking
 * before it touches anything; the screens of the app only decide what to show. */

export type Result<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

async function attempt<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    const data = await work();
    revalidatePath('/', 'layout');
    return { ok: true, data };
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof Problem) return { ok: false, error: err.message };
    console.error(err);
    return { ok: false, error: 'Something went wrong. Try again.' };
  }
}

/* ---- signing in ---- */
const inside = (next: unknown) => (typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : '/');

export async function signIn(input: { email: string; password: string; next?: string }) {
  return attempt(async () => {
    await startSession(await accounts.signIn(input.email, input.password, await address()));
    redirect(inside(input.next));
  });
}
export async function signOut() {
  const token = await sessionToken();
  if (token) await accounts.signOut(token);
  await endSession();
  redirect('/login');
}
export async function forgot(input: { email: string }) {
  return attempt(async () => void (await accounts.forgot(input.email, await address())));
}
export async function setPassword(input: { token: string; password: string }) {
  return attempt(async () => {
    await startSession(await accounts.useLink(String(input.token), input.password));
    redirect('/');
  });
}
export async function changePassword(input: { old: string; next: string }) {
  return attempt(async () => {
    const user = await requireUser();
    await accounts.changePassword(user, input.old, input.next, (await sessionToken())!);
  });
}

/* ---- Super Admin ---- */
export async function createTenant(input: { name: string; adminName: string; adminEmail: string; screenLimit: number; price: string }) {
  return attempt(async () => {
    const user = await requireSuper();
    const made = await tenants.createTenant(input);
    await accounts.record(user, made.id, 'Created the restaurant');
    return made;
  });
}
export async function updateTenant(id: number, change: { name?: string; status?: 'active' | 'suspended'; screenLimit?: number }) {
  return attempt(async () => {
    const user = await requireSuper();
    const status = change.status === 'suspended' || change.status === 'active' ? change.status : undefined;
    await tenants.updateTenant(Number(id), { name: change.name, screenLimit: change.screenLimit, status });
    await accounts.record(user, Number(id), status ? (status === 'suspended' ? 'Suspended the restaurant' : 'Turned the restaurant on again')
      : change.screenLimit !== undefined ? `Changed the screen limit to ${Number(change.screenLimit)}` : 'Renamed the restaurant');
  });
}
export async function setPrice(id: number, input: { price: string; currency: string }) {
  return attempt(async () => {
    const user = await requireSuper();
    await billing.setPrice(Number(id), input);
    await accounts.record(user, Number(id), 'Changed the monthly price');
  });
}
export async function addPayment(id: number, input: { amount: string; months: number; paidOn: string; note: string; last: number }) {
  return attempt(async () => {
    const user = await requireSuper();
    const made = await billing.addPayment(user, Number(id), input);
    await accounts.record(user, Number(id), `Recorded a payment of ${money(made.amount, made.currency)}, paid until ${made.to}`);
  });
}
export async function removePayment(id: number, payment: number) {
  return attempt(async () => {
    const user = await requireSuper();
    await billing.removePayment(Number(id), Number(payment));
    await accounts.record(user, Number(id), 'Removed a payment');
  });
}
export async function openTenant(id: number) {
  const user = await requireSuper();
  await requireTenant(id);
  await accounts.record(user, Number(id), 'Opened the restaurant');
  redirect(`/r/${Number(id)}/ads`);
}

/* ---- people ---- */
const roleOf = (role: unknown) => (role === 'admin' ? 'admin' : 'staff');
export async function addMember(tenantId: number, input: { name: string; email: string; role: string }) {
  return attempt(async () => {
    const { tenant } = await requireTenant(tenantId, 'admin');
    return accounts.addMember(tenant.id, { ...input, role: roleOf(input.role) });
  });
}
export async function updateMember(tenantId: number, userId: number, role: string) {
  return attempt(async () => {
    const { tenant } = await requireTenant(tenantId, 'admin');
    await accounts.updateMember(tenant.id, Number(userId), roleOf(role));
  });
}
export async function removeMember(tenantId: number, userId: number) {
  return attempt(async () => {
    const { tenant } = await requireTenant(tenantId, 'admin');
    await accounts.removeMember(tenant.id, Number(userId));
  });
}
export async function resetMember(tenantId: number, userId: number) {
  return attempt(async () => {
    const { tenant, user } = await requireTenant(tenantId, 'admin');
    const made = await accounts.resetMember(user, tenant.id, Number(userId));
    if (user.isSuperAdmin) await accounts.record(user, tenant.id, `Made a password link for ${made.email}`);
    return made;
  });
}
export async function updateSettings(tenantId: number, change: { playMode?: 'shuffle' | 'order'; allowRepeat?: boolean; showName?: boolean }) {
  return attempt(async () => {
    const { tenant } = await requireTenant(tenantId, change.allowRepeat === undefined && change.showName === undefined ? undefined : 'admin');
    await ads.updateSettings(tenant.id, change);
  });
}

/* ---- screens ---- */
export async function addScreen(tenantId: number, input: { name: string; orientation: string; code?: string }) {
  return attempt(async () => {
    const { tenant } = await requireTenant(tenantId, 'admin');
    return screens.addScreen(tenant.id, input);
  });
}
export async function connectScreen(tenantId: number, screenId: number, code: string) {
  return attempt(async () => {
    const { tenant } = await requireTenant(tenantId, 'admin');
    await screens.connectScreen(tenant.id, Number(screenId), code);
  });
}
export async function disconnectScreen(tenantId: number, screenId: number) {
  return attempt(async () => {
    const { tenant } = await requireTenant(tenantId, 'admin');
    await screens.disconnectScreen(tenant.id, Number(screenId));
  });
}
export async function updateScreen(tenantId: number, screenId: number, change: { name?: string; orientation?: string; turn?: number }) {
  return attempt(async () => {
    const { tenant } = await requireTenant(tenantId, 'admin');
    await screens.updateScreen(tenant.id, Number(screenId), change);
  });
}
export async function deleteScreen(tenantId: number, screenId: number) {
  return attempt(async () => {
    const { tenant } = await requireTenant(tenantId, 'admin');
    await screens.deleteScreen(tenant.id, Number(screenId));
  });
}

/* ---- ads: staff may do all of these ---- */
export async function saveAd(tenantId: number, id: number, change: ads.AdChange) {
  return attempt(async () => {
    const { tenant } = await requireTenant(tenantId);
    await ads.saveAd(tenant.id, Number(id), change);
  });
}
export async function enableAds(tenantId: number, ids: number[], enabled: boolean) {
  return attempt(async () => {
    const { tenant } = await requireTenant(tenantId);
    await ads.enableAds(tenant.id, ids, Boolean(enabled));
  });
}
export async function orderAds(tenantId: number, ids: number[]) {
  return attempt(async () => {
    const { tenant } = await requireTenant(tenantId);
    await ads.orderAds(tenant.id, ids);
  });
}
export async function setAdOnScreen(tenantId: number, id: number, screenId: number, on: boolean) {
  return attempt(async () => {
    const { tenant } = await requireTenant(tenantId);
    await ads.setAdOnScreen(tenant.id, Number(id), Number(screenId), Boolean(on));
  });
}
export async function deleteAd(tenantId: number, id: number) {
  return attempt(async () => {
    const { tenant } = await requireTenant(tenantId);
    await ads.deleteAd(tenant.id, Number(id));
  });
}
