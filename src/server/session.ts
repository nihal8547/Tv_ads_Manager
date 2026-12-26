import { and, eq, gt } from 'drizzle-orm';
import { db } from '@/db';
import { memberships, sessions, tenants, users, type Role } from '@/db/schema';
import { sha256 } from './password';

/* Used by both the Next.js app and the Node service. */
export const SESSION_COOKIE = 'tvads_session';
export const SESSION_DAYS = 60;

export type User = { id: number; email: string; name: string; isSuperAdmin: boolean };
export type Tenant = { id: number; name: string; status: 'active' | 'suspended'; screenLimit: number };
export type Access = { tenant: Tenant; role: Role };

export async function userFromToken(token: string | undefined): Promise<User | null> {
  if (!token) return null;
  const [user] = await db()
    .select({ id: users.id, email: users.email, name: users.name, isSuperAdmin: users.isSuperAdmin })
    .from(sessions).innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date())));
  return user ?? null;
}

/** What this user may do in this tenant, or null. A Super Admin has full access everywhere. */
export async function accessFor(user: User, tenantId: number): Promise<Access | null> {
  if (!Number.isSafeInteger(tenantId) || tenantId < 1 || tenantId > 2147483647) return null;
  const [row] = await db()
    .select({ id: tenants.id, name: tenants.name, status: tenants.status, screenLimit: tenants.screenLimit, role: memberships.role })
    .from(tenants)
    .leftJoin(memberships, and(eq(memberships.tenantId, tenants.id), eq(memberships.userId, user.id)))
    .where(eq(tenants.id, tenantId));
  if (!row) return null;
  const { role, ...tenant } = row;
  if (user.isSuperAdmin) return { tenant, role: 'admin' };
  if (!role || tenant.status !== 'active') return null;
  return { tenant, role };
}
