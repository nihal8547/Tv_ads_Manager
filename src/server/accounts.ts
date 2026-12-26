import { and, asc, desc, eq, gt, lt, ne, sql } from 'drizzle-orm';
import { db, type Tx } from '@/db';
import { auditLog, loginAttempts, memberships, passwordLinks, sessions, tenants, users, type Role } from '@/db/schema';
import { appUrl, canMail, mailLink } from './mail';
import { checkPassword, hashPassword, MIN_PASSWORD, randomToken, sha256 } from './password';
import { emailOf, Problem, text } from './problem';
import { SESSION_DAYS, type User } from './session';

const MINUTES = 60_000;

/* ---- signing in ---- */

/** Counts a try. True when there were too many in the last quarter of an hour. */
async function tooMany(key: string, max: number) {
  const since = new Date(Date.now() - 15 * MINUTES);
  const [{ n }] = await db().select({ n: sql<number>`count(*)::int` }).from(loginAttempts).where(and(eq(loginAttempts.key, key), gt(loginAttempts.at, since)));
  return n >= max;
}

export async function signIn(emailInput: unknown, password: unknown, address: string): Promise<string> {
  const email = emailOf(emailInput);
  const keys = [`email:${email}`, `ip:${address}`];
  if ((await tooMany(keys[0], 10)) || (await tooMany(keys[1], 50))) throw new Problem('Too many tries. Wait 15 minutes and try again.');
  const [user] = await db().select().from(users).where(eq(users.email, email));
  const given = typeof password === 'string' ? password.slice(0, 200) : '';
  if (!(await checkPassword(given, user?.passwordHash))) {
    await db().insert(loginAttempts).values(keys.map((key) => ({ key })));
    throw new Problem('The email or password is not right.');
  }
  await db().delete(loginAttempts).where(eq(loginAttempts.key, keys[0]));
  await db().delete(loginAttempts).where(lt(loginAttempts.at, new Date(Date.now() - 60 * MINUTES)));
  await db().delete(sessions).where(lt(sessions.expiresAt, new Date()));
  return openSession(user.id);
}

export async function openSession(userId: number, tx: Pick<Tx, 'insert'> = db()) {
  const token = randomToken();
  await tx.insert(sessions).values({ tokenHash: sha256(token), userId, expiresAt: new Date(Date.now() + SESSION_DAYS * 24 * 60 * MINUTES) });
  return token;
}
export const signOut = (token: string) => db().delete(sessions).where(eq(sessions.tokenHash, sha256(token)));

/* ---- passwords ---- */

const goodPassword = (value: unknown) => {
  if (typeof value !== 'string' || value.length < MIN_PASSWORD) throw new Problem(`Use ${MIN_PASSWORD} characters or more.`);
  if (value.length > 200) throw new Problem('That password is too long.');
  return value;
};

export async function changePassword(user: User, old: unknown, next: unknown, keepToken: string) {
  const [row] = await db().select().from(users).where(eq(users.id, user.id));
  if (await tooMany(`change:${user.id}`, 10)) throw new Problem('Too many tries. Wait 15 minutes and try again.');
  if (!(await checkPassword(typeof old === 'string' ? old.slice(0, 200) : '', row?.passwordHash))) {
    await db().insert(loginAttempts).values({ key: `change:${user.id}` });
    throw new Problem('The current password is not right.');
  }
  const passwordHash = await hashPassword(goodPassword(next));
  await db().transaction(async (tx) => {
    await tx.update(users).set({ passwordHash }).where(eq(users.id, user.id));
    await tx.delete(sessions).where(and(eq(sessions.userId, user.id), ne(sessions.tokenHash, sha256(keepToken))));
  });
}

/** What the person who made the login sees: either it was emailed, or here is the link to pass on. */
export type LinkResult = { email: string; sent: boolean; link: string | null };

async function makeLink(userId: number, email: string, first: boolean): Promise<LinkResult> {
  const token = randomToken();
  await db().transaction(async (tx) => {
    await tx.delete(passwordLinks).where(eq(passwordLinks.userId, userId));
    await tx.insert(passwordLinks).values({ tokenHash: sha256(token), userId, expiresAt: new Date(Date.now() + (first ? 7 * 24 * 60 : 120) * MINUTES) });
  });
  const link = `${appUrl()}/set-password/${token}`;
  const sent = await mailLink(email, link, first);
  return { email, sent, link: sent ? null : link };
}

export async function linkOwner(token: string) {
  const [row] = await db().select({ id: users.id, email: users.email }).from(passwordLinks).innerJoin(users, eq(users.id, passwordLinks.userId))
    .where(and(eq(passwordLinks.tokenHash, sha256(token)), gt(passwordLinks.expiresAt, new Date())));
  return row ?? null;
}

/** Sets the password, ends every older login, and signs in. */
export async function useLink(token: string, password: unknown): Promise<string> {
  const passwordHash = await hashPassword(goodPassword(password));
  return db().transaction(async (tx) => {
    const [used] = await tx.delete(passwordLinks).where(and(eq(passwordLinks.tokenHash, sha256(token)), gt(passwordLinks.expiresAt, new Date()))).returning();
    if (!used) throw new Problem('This link has expired or was already used. Ask for a new one.');
    await tx.update(users).set({ passwordHash }).where(eq(users.id, used.userId));
    await tx.delete(sessions).where(eq(sessions.userId, used.userId));
    return openSession(used.userId, tx);
  });
}

/** Never says whether the account exists. */
export async function forgot(emailInput: unknown, address: string) {
  const email = emailOf(emailInput);
  if (!canMail()) return;
  const keys = [`forgot:${email}`, `forgot-ip:${address}`];
  if ((await tooMany(keys[0], 3)) || (await tooMany(keys[1], 20))) return;
  await db().insert(loginAttempts).values(keys.map((key) => ({ key })));
  const [user] = await db().select().from(users).where(eq(users.email, email));
  if (user) await makeLink(user.id, email, false);
}

/* ---- people of a restaurant ---- */

export type Member = { id: number; name: string; email: string; role: Role; ready: boolean };
export const members = (tenantId: number): Promise<Member[]> =>
  db().select({ id: users.id, name: users.name, email: users.email, role: memberships.role, ready: sql<boolean>`${users.passwordHash} IS NOT NULL` })
    .from(memberships).innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.tenantId, tenantId)).orderBy(asc(memberships.role), asc(users.id));

export async function addMember(tenantId: number, input: { name: unknown; email: unknown; role: Role }): Promise<LinkResult | { email: string; existing: true }> {
  const name = text(input.name, 80, 'Enter a name.');
  const email = emailOf(input.email);
  const made = await db().transaction(async (tx) => {
    const [created] = await tx.insert(users).values({ email, name }).onConflictDoNothing().returning();
    const user = created ?? (await tx.select().from(users).where(eq(users.email, email)))[0];
    const added = await tx.insert(memberships).values({ userId: user.id, tenantId, role: input.role }).onConflictDoNothing().returning();
    if (!added.length) throw new Problem('This person already has a login here.');
    return { id: user.id, isNew: Boolean(created) };
  });
  // Someone who already has an account keeps their own password. Nobody else gets a link to it.
  return made.isNew ? makeLink(made.id, email, true) : { email, existing: true };
}

async function member(tenantId: number, userId: number) {
  const [row] = await db().select({ email: users.email, passwordHash: users.passwordHash, isSuperAdmin: users.isSuperAdmin, role: memberships.role })
    .from(memberships).innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.tenantId, tenantId), eq(memberships.userId, userId)));
  if (!row) throw new Problem('This login was already removed.');
  return row;
}

/**
 * A new password link for someone in this restaurant. A restaurant admin may only do this
 * for people who belong to this restaurant alone: the link opens the whole account.
 */
export async function resetMember(by: User, tenantId: number, userId: number): Promise<LinkResult> {
  const row = await member(tenantId, userId);
  if (!by.isSuperAdmin) {
    const all = await db().select().from(memberships).where(eq(memberships.userId, userId));
    if (row.isSuperAdmin || all.length > 1) throw new Problem('This person also works for another restaurant. Ask them to use "Forgot password?" on the login page.');
  }
  return makeLink(userId, row.email, !row.passwordHash);
}

/** The restaurant always keeps at least one admin. */
async function keepAdmin(tx: Tx, tenantId: number, userId: number) {
  await tx.select().from(tenants).where(eq(tenants.id, tenantId)).for('update');
  const others = await tx.select().from(memberships).where(and(eq(memberships.tenantId, tenantId), eq(memberships.role, 'admin'), ne(memberships.userId, userId)));
  if (!others.length) throw new Problem('A restaurant needs at least one admin.');
}

export async function updateMember(tenantId: number, userId: number, role: Role) {
  await member(tenantId, userId);
  await db().transaction(async (tx) => {
    if (role !== 'admin') await keepAdmin(tx, tenantId, userId);
    await tx.update(memberships).set({ role }).where(and(eq(memberships.tenantId, tenantId), eq(memberships.userId, userId)));
  });
}

export async function removeMember(tenantId: number, userId: number) {
  await db().transaction(async (tx) => {
    await keepAdmin(tx, tenantId, userId);
    await tx.delete(memberships).where(and(eq(memberships.tenantId, tenantId), eq(memberships.userId, userId)));
    // An account that belongs nowhere is of no use, and its email can then be added again.
    const left = await tx.select().from(memberships).where(eq(memberships.userId, userId));
    if (!left.length) await tx.delete(users).where(and(eq(users.id, userId), eq(users.isSuperAdmin, false)));
  });
}

export const myTenants = (user: User) =>
  db().select({ id: tenants.id, name: tenants.name, status: tenants.status }).from(memberships).innerJoin(tenants, eq(tenants.id, memberships.tenantId))
    .where(eq(memberships.userId, user.id)).orderBy(asc(tenants.name));

/* ---- what Super Admins see ---- */

export async function allAdmins() {
  const list = await db().select({ id: users.id, name: users.name, email: users.email, isSuperAdmin: users.isSuperAdmin, tenantId: tenants.id, tenant: tenants.name })
    .from(users).leftJoin(memberships, and(eq(memberships.userId, users.id), eq(memberships.role, 'admin'))).leftJoin(tenants, eq(tenants.id, memberships.tenantId))
    .orderBy(desc(users.isSuperAdmin), asc(tenants.name), asc(users.id));
  return list.filter((u) => u.isSuperAdmin || u.tenantId);
}

export const record = (user: User, tenantId: number | null, action: string) => db().insert(auditLog).values({ userId: user.id, tenantId, action });

export const activity = () =>
  db().select({ id: auditLog.id, action: auditLog.action, at: auditLog.createdAt, by: users.name, email: users.email, tenant: tenants.name })
    .from(auditLog).leftJoin(users, eq(users.id, auditLog.userId)).leftJoin(tenants, eq(tenants.id, auditLog.tenantId))
    .orderBy(desc(auditLog.id)).limit(200);
