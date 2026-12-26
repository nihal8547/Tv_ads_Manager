import Link from 'next/link';
import type { ReactNode } from 'react';
import { LiveProvider } from '@/components/live';
import { requireTenant } from '@/server/auth';

export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  const { tenant, user } = await requireTenant((await params).id);
  return (
    <LiveProvider tenant={tenant.id}>
      {user.isSuperAdmin && <div className="as"><span>You are inside {tenant.name}</span><Link href={`/admin/tenants/${tenant.id}`}>Back to Super Admin</Link></div>}
      {children}
    </LiveProvider>
  );
}
