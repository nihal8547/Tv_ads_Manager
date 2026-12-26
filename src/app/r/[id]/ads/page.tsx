import type { Metadata } from 'next';
import Link from 'next/link';
import { AdsHome } from '@/components/ads-home';
import { Head, Icon, Nav, tenantTabs } from '@/components/ui';
import { listAds, readSettings } from '@/server/ads';
import { requireTenant } from '@/server/auth';
import { listScreens } from '@/server/screens';

export const metadata: Metadata = { title: 'Ads' };

export default async function Ads({ params }: { params: Promise<{ id: string }> }) {
  const { tenant, role } = await requireTenant((await params).id);
  const [ads, screens, settings] = await Promise.all([listAds(tenant.id), listScreens(tenant.id), readSettings(tenant.id)]);
  const n = screens.filter((s) => s.connected).length;
  return (
    <main className="phone with-nav">
      <Head title={tenant.name} sub={n ? `${n} ${n === 1 ? 'screen' : 'screens'} connected` : undefined} />
      <div className="body" style={{ gap: 9 }}>
        {!ads.length && <div className="empty"><h2>No ads yet</h2><p>Add a picture or a video. It is fitted to your TVs for you.</p></div>}
        {!n && role === 'admin' && <Link className="card item" href={`/r/${tenant.id}/screens${screens.length ? '' : '/new'}`}><span className="grow"><span className="name">Connect your first TV</span><br /><span className="note">Scan the QR code it shows</span></span><Icon name="next" size={20} /></Link>}
        <AdsHome tenant={tenant.id} ads={ads} screens={screens} mode={settings.playMode} />
      </div>
      <div className="bar"><Link className="btn main" href={`/r/${tenant.id}/ads/new`}><Icon name="plus" />Add ad</Link></div>
      <Nav tabs={tenantTabs(tenant.id, role === 'admin')} now="Ads" />
    </main>
  );
}
