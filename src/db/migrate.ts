import type { ClientBase } from 'pg';
import { publicMigrations, tenantMigrations, type Migration } from './migrations';

async function apply(client: ClientBase, schema: string, migrations: Migration[]) {
  const done = new Set((await client.query('SELECT name FROM public.schema_migrations WHERE schema_name = $1', [schema])).rows.map((r) => r.name));
  for (const m of migrations) {
    if (done.has(m.name)) continue;
    await client.query(`SET LOCAL search_path TO "${schema}", public`);
    await client.query(m.sql);
    await client.query('INSERT INTO public.schema_migrations (schema_name, name) VALUES ($1, $2)', [schema, m.name]);
  }
}

/** Creates a tenant's schema and tables. Call inside a transaction. */
export async function createTenantSchema(client: ClientBase, schema: string) {
  if (!/^tenant_\d+$/.test(schema)) throw new Error('Bad schema name');
  await client.query(`CREATE SCHEMA "${schema}"`);
  await apply(client, schema, tenantMigrations);
}

/** Brings the public schema and every tenant schema up to date, one transaction each. */
export async function migrateAll(client: ClientBase) {
  await client.query('SELECT pg_advisory_lock(730021)');
  const inTransaction = async (work: () => Promise<void>) => {
    await client.query('BEGIN');
    try {
      await work();
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }
  };
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS public.schema_migrations (
      schema_name text NOT NULL, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (schema_name, name))`);
    await inTransaction(() => apply(client, 'public', publicMigrations));
    const { rows } = await client.query('SELECT schema_name FROM public.tenants ORDER BY id');
    for (const { schema_name } of rows) await inTransaction(() => apply(client, schema_name, tenantMigrations));
    return rows.length;
  } finally {
    await client.query('SELECT pg_advisory_unlock(730021)');
  }
}
