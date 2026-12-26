import type { Metadata } from 'next';
import Link from 'next/link';
import { ScreenList } from '@/components/screen-forms';
import { Head, Icon, Nav, tenantTabs } from '@/components/ui';
import { listAds } from '@/server/ads';
import { requireTenant } from '@/server/auth';
import { listScreens } from '@/server/screens';

export const metadata: Metadata = { title: 'Screens' };

export default async function Screens({ params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requireTenant((await params).id, 'admin');
  const [screens, ads] = await Promise.all([listScreens(tenant.id), listAds(tenant.id)]);
  return (
    <main className="phone with-nav">
      <Head title="Screens" sub={`${screens.length} of ${tenant.screenLimit} used`} />
      <div className="body">
        {screens.length ? <ScreenList tenant={tenant.id} screens={screens} ads={ads} /> : <div className="empty"><h2>No screens yet</h2><p>Give each TV a name, like Main hall or Counter, then scan the QR code it shows.</p></div>}
        {screens.length > 1 && <p className="note" style={{ margin: '4px 4px 0' }}>Screens never show the same ad at the same time. Keep more ads turned on than you have screens.</p>}
      </div>
      <div className="bar">
        {screens.length < tenant.screenLimit
          ? <Link className="btn main" href={`/r/${tenant.id}/screens/new`}><Icon name="plus" />Add screen</Link>
          : <p className="note" style={{ textAlign: 'center' }}>All {tenant.screenLimit} screens of your plan are used.</p>}
      </div>
      <Nav tabs={tenantTabs(tenant.id, true)} now="Screens" />
    </main>
  );
}
