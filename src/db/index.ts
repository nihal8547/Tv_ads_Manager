import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import * as schema from './schema';

const globals = globalThis as unknown as { tvPool?: pg.Pool };

export function pool(): pg.Pool {
  if (!globals.tvPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is not set');
    globals.tvPool = new pg.Pool({ connectionString, max: Number(process.env.DATABASE_POOL || 10) });
    globals.tvPool.on('error', (err) => console.error('Database connection lost:', err.message));
  }
  return globals.tvPool;
}

let instance: ReturnType<typeof make> | undefined;
const make = () => drizzle(pool(), { schema });
export const db = () => (instance ??= make());
export type Tx = Parameters<Parameters<ReturnType<typeof make>['transaction']>[0]>[0];

export const schemaName = (tenantId: number) => `tenant_${tenantId}`;

/**
 * Runs `work` in a transaction that sees one tenant's tables, plus the public ones.
 * SET LOCAL ends with the transaction, so the pooled connection never carries a
 * tenant over to the next request.
 */
export function withTenant<T>(tenantId: number, work: (tx: Tx) => Promise<T>): Promise<T> {
  if (!Number.isSafeInteger(tenantId) || tenantId < 1) throw new Error('Bad tenant id');
  return db().transaction(async (tx) => {
    await tx.execute(sql.raw(`SET LOCAL search_path TO "${schemaName(tenantId)}", public`));
    return work(tx);
  });
}

/** Tells the TV service that a tenant's ads, screens or settings changed. */
export async function notifyTenant(tenantId: number, tx: Pick<Tx, 'execute'> = db()) {
  await tx.execute(sql`SELECT pg_notify('tenant_changed', ${String(tenantId)})`);
}
