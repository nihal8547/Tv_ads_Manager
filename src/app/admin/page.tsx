import type { Metadata } from 'next';
import Link from 'next/link';
import { TenantList } from '@/components/office';
import { OfficeFrame } from '@/components/office-frame';
import { Head, Icon } from '@/components/ui';
import { requireSuper } from '@/server/auth';
import { today } from '@/shared/billing';
import { allTenants } from '@/server/tenants';

export const metadata: Metadata = { title: 'Tenants' };

export default async function Tenants() {
  await requireSuper();
  return (
    <OfficeFrame now="Tenants" full>
      <Head title="Tenants" sub="Super Admin" />
      <div className="body">
        <TenantList tenants={await allTenants()} day={today()} />
        <div className="end"><Link className="btn main" href="/admin/new"><Icon name="plus" />Add tenant</Link></div>
      </div>
    </OfficeFrame>
  );
}
