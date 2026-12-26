import type { Metadata } from 'next';
import { MyAccount, RepeatSwitch, Team } from '@/components/settings';
import { Head, Nav, tenantTabs } from '@/components/ui';
import { members } from '@/server/accounts';
import { readSettings } from '@/server/ads';
import { requireTenant } from '@/server/auth';

export const metadata: Metadata = { title: 'Settings' };

export default async function Settings({ params }: { params: Promise<{ id: string }> }) {
  const { tenant, role, user } = await requireTenant((await params).id);
  const admin = role === 'admin';
  return (
    <main className="phone with-nav">
      <Head title="Settings" sub={tenant.name} />
      <div className="body" style={{ gap: 14 }}>
        {admin && <Team tenant={tenant.id} me={user.id} members={await members(tenant.id)} />}
        {admin && <RepeatSwitch tenant={tenant.id} value={(await readSettings(tenant.id)).allowRepeat} />}
        <MyAccount />
      </div>
      <Nav tabs={tenantTabs(tenant.id, admin)} now="Settings" />
    </main>
  );
}
