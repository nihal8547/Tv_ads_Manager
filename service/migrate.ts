import pg from 'pg';
import { migrateAll } from '@/db/migrate';
import { hashPassword } from '@/server/password';

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const tenants = await migrateAll(client);
  console.log(`Database is up to date (${tenants} tenant schemas).`);
  const { rows } = await client.query('SELECT 1 FROM public.users WHERE is_super_admin LIMIT 1');
  if (!rows.length) {
    const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.SUPER_ADMIN_PASSWORD;
    if (!email || !password || password.length < 8) {
      throw new Error('There is no Super Admin yet. Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD (8 characters or more) and run this again.');
    }
    await client.query(
      `INSERT INTO public.users (email, name, password_hash, is_super_admin) VALUES ($1, 'Super Admin', $2, true)
       ON CONFLICT (email) DO UPDATE SET is_super_admin = true`,
      [email, await hashPassword(password)],
    );
    console.log(`Super Admin created: ${email}`);
  }
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await client.end();
}
