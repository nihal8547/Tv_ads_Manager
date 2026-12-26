import type { Metadata } from 'next';
import { PayChip } from '@/components/pay-chip';
import { MyAccount, SpareScreens, Team } from '@/components/settings';
import { Head, Nav, tenantTabs } from '@/components/ui';
import { members } from '@/server/accounts';
import { readBilling } from '@/server/billing';
import { dayWords, money, payState, today } from '@/shared/billing';
import { readSettings } from '@/server/ads';
import { requireTenant } from '@/server/auth';

export const metadata: Metadata = { title: 'Settings' };

export default async function Settings({ params }: { params: Promise<{ id: string }> }) {
  const { tenant, role, user } = await requireTenant((await params).id);
  const admin = role === 'admin';
  const settings = await readSettings(tenant.id);
  const billing = await readBilling(tenant.id);
  const state = payState(billing, today());
  return (
    <main className="phone with-nav">
      <Head title="Settings" sub={tenant.name} />
      <div className="body" style={{ gap: 14 }}>
        {admin && <Team tenant={tenant.id} me={user.id} members={await members(tenant.id)} />}
        {admin && <SpareScreens tenant={tenant.id} showName={settings.showName} allowRepeat={settings.allowRepeat} />}
        {admin && billing.price !== null && billing.price > 0 && (
          <div className="card between" style={{ padding: '12px 16px' }}>
            <div className="grow"><div className="name">Your plan: {money(billing.price, billing.currency)} a month</div><div className="note">{tenant.screenLimit} screens{billing.paidUntil && `, paid until ${dayWords(billing.paidUntil)}`}</div></div>
            <PayChip state={state} />
          </div>
        )}
        <MyAccount />
      </div>
      <Nav tabs={tenantTabs(tenant.id, admin)} now="Settings" />
    </main>
  );
}
