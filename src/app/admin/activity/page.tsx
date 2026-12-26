import type { Metadata } from 'next';
import { OfficeFrame } from '@/components/office-frame';
import { Head } from '@/components/ui';
import { When } from '@/components/when';
import { activity } from '@/server/accounts';
import { requireSuper } from '@/server/auth';

export const metadata: Metadata = { title: 'Activity' };

export default async function Activity() {
  await requireSuper();
  const list = await activity();
  return (
    <OfficeFrame now="Activity">
      <Head title="Activity" sub="What Super Admins did" />
      <div className="body">
        {!list.length && <p className="note">Nothing yet.</p>}
        {list.length > 0 && <div className="card lines">{list.map((a) => (
          <div key={a.id} style={{ padding: '12px 16px' }}><div className="name">{a.action}</div><div className="note">{[a.tenant, a.by || a.email].filter(Boolean).join(', ')}<br /><When at={a.at.toISOString()} /></div></div>
        ))}</div>}
      </div>
    </OfficeFrame>
  );
}
