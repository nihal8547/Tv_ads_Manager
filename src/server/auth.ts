import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { accessFor, SESSION_COOKIE, SESSION_DAYS, userFromToken } from './session';

export const sessionToken = async () => (await cookies()).get(SESSION_COOKIE)?.value;
export const currentUser = cache(async () => userFromToken(await sessionToken()));

export async function requireUser() {
  return (await currentUser()) ?? redirect('/login');
}
export async function requireSuper() {
  const user = await requireUser();
  return user.isSuperAdmin ? user : redirect('/');
}
const access = cache(async (tenantId: number) => {
  const user = await requireUser();
  const found = await accessFor(user, tenantId);
  return found ? { user, ...found } : null;
});
/** The restaurant in the address, if this person may open it. */
export async function requireTenant(id: string | number, role?: 'admin') {
  const found = (await access(Number(id))) ?? redirect('/');
  if (role === 'admin' && found.role !== 'admin') redirect(`/r/${found.tenant.id}/ads`);
  return found;
}

export async function startSession(token: string) {
  const https = (await headers()).get('x-forwarded-proto')?.split(',')[0] === 'https';
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: https, path: '/', maxAge: SESSION_DAYS * 86400 });
}
export const endSession = async () => void (await cookies()).delete(SESSION_COOKIE);
export const address = async () => (await headers()).get('x-forwarded-for')?.split(',').pop()?.trim() || 'local';
