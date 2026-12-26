import { asc, eq, sql } from 'drizzle-orm';
import { db, notifyTenant, pool, schemaName } from '@/db';
import { createTenantSchema } from '@/db/migrate';
import { tenants } from '@/db/schema';
import { CURRENCY, type Billing } from '@/shared/billing';
import { addMember } from './accounts';
import { amountOf, billingColumns } from './billing';
import { emailOf, Problem, text, whole } from './problem';

/** A new restaurant: its row, its own schema with its own tables, and its first admin. */
export async function createTenant(input: { name: unknown; adminName: unknown; adminEmail: unknown; screenLimit: unknown; price: unknown }) {
  const name = text(input.name, 80, 'Enter the restaurant name.');
  const adminName = text(input.adminName, 80, 'Enter the admin name.');
  const adminEmail = emailOf(input.adminEmail);
  const limit = whole(input.screenLimit, 1, 200);
  const price = amountOf(input.price, 'Enter the monthly price as a number.');
  const client = await pool().connect();
  let id: number;
  try {
    await client.query('BEGIN');
    // The schema is named after the id, which only exists after the row does.
    ({ rows: [{ id }] } = await client.query(`INSERT INTO public.tenants (name, schema_name, screen_limit, price, currency) VALUES ($1, 'new_' || gen_random_uuid(), $2, $3, $4) RETURNING id`, [name, limit, price, CURRENCY]));
    await client.query('UPDATE public.tenants SET schema_name = $1 WHERE id = $2', [schemaName(id), id]);
    await createTenantSchema(client, schemaName(id));
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  const login = await addMember(id, { name: adminName, email: adminEmail, role: 'admin' });
  await notifyTenant(id);
  return { id, login };
}

export type TenantRow = Billing & { id: number; name: string; status: 'active' | 'suspended'; screenLimit: number; connected: number; ads: number; admin: string | null };

export async function allTenants(): Promise<TenantRow[]> {
  const list = await db().select({
    id: tenants.id, name: tenants.name, status: tenants.status, screenLimit: tenants.screenLimit, ...billingColumns,
    connected: sql<number>`(SELECT count(*)::int FROM public.tv_devices d WHERE d.tenant_id = tenants.id)`,
    admin: sql<string | null>`(SELECT u.email FROM public.memberships m JOIN public.users u ON u.id = m.user_id WHERE m.tenant_id = tenants.id AND m.role = 'admin' ORDER BY u.id LIMIT 1)`,
  }).from(tenants).orderBy(asc(tenants.name));
  if (!list.length) return [];
  // schemaName() only ever gives tenant_<number>.
  const counts = await db().execute<{ id: number; n: number }>(sql.raw(list.map((t) => `SELECT ${t.id} AS id, count(*)::int AS n FROM "${schemaName(t.id)}".creatives`).join(' UNION ALL ')));
  const ads = new Map(counts.rows.map((r) => [r.id, r.n]));
  return list.map((t) => ({ ...t, ads: ads.get(t.id) ?? 0 }));
}

export async function updateTenant(id: number, change: { name?: unknown; status?: 'active' | 'suspended'; screenLimit?: unknown }) {
  const set = {
    ...(change.name !== undefined ? { name: text(change.name, 80, 'Enter the restaurant name.') } : {}),
    ...(change.status ? { status: change.status } : {}),
    ...(change.screenLimit !== undefined ? { screenLimit: whole(change.screenLimit, 1, 200) } : {}),
  };
  const done = await db().update(tenants).set(set).where(eq(tenants.id, id)).returning({ id: tenants.id });
  if (!done.length) throw new Problem('This restaurant does not exist.');
  await notifyTenant(id);
}
