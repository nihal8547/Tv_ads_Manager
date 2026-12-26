import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BillingCard } from '@/components/billing';
import { TenantActions } from '@/components/office';
import { OfficeFrame } from '@/components/office-frame';
import { Head, StatusChip } from '@/components/ui';
import { schemaName } from '@/db';
import { members } from '@/server/accounts';
import { requireSuper } from '@/server/auth';
import { listPayments } from '@/server/billing';
import { today } from '@/shared/billing';
import { allTenants } from '@/server/tenants';

export const metadata: Metadata = { title: 'Tenant' };

export default async function Tenant({ params }: { params: Promise<{ id: string }> }) {
  await requireSuper();
  const id = Number((await params).id);
  const tenant = (await allTenants()).find((t) => t.id === id) ?? notFound();
  const people = await members(id);
  const admin = people.find((m) => m.role === 'admin');
  return (
    <OfficeFrame now="Tenants" nav={false}>
      <Head title={tenant.name} sub="Tenant" back="/admin"><StatusChip status={tenant.status} /></Head>
      <div className="body">
        <div className="card lines">
          <div className="fact"><span>Screens connected</span><span>{tenant.connected} of {tenant.screenLimit}</span></div>
          <div className="fact"><span>Ads</span><span>{tenant.ads}</span></div>
          <div className="fact"><span>Admin</span><span>{admin?.email ?? 'None'}</span></div>
          <div className="fact"><span>Staff logins</span><span>{people.filter((m) => m.role === 'staff').length}</span></div>
          <div className="fact"><span>Database schema</span><span>{schemaName(id)}</span></div>
        </div>
        <BillingCard tenant={id} billing={tenant} payments={await listPayments(id)} day={today()} />
        <TenantActions tenant={tenant} admin={admin?.id ?? null} />
      </div>
    </OfficeFrame>
  );
}
