import type { Metadata } from 'next';
import Link from 'next/link';
import { OfficeFrame } from '@/components/office-frame';
import { MyAccount } from '@/components/settings';
import { Head, Icon } from '@/components/ui';
import { allAdmins } from '@/server/accounts';
import { requireSuper } from '@/server/auth';

export const metadata: Metadata = { title: 'Admins' };

export default async function Admins() {
  const me = await requireSuper();
  const list = await allAdmins();
  return (
    <OfficeFrame now="Admins">
      <Head title="Admins" sub="Everyone who manages a restaurant" />
      <div className="body">
        <div className="card lines">
          {list.map((u) => {
            const words = <span className="grow"><span className="name">{u.name || u.email}{u.id === me.id && ' (you)'}</span><br /><span className="note" style={{ overflowWrap: 'anywhere' }}>{u.email}<br />{u.tenant ?? 'Super Admin'}</span></span>;
            return u.tenantId
              ? <Link key={`${u.id}-${u.tenantId}`} className="item" href={`/admin/tenants/${u.tenantId}`}>{words}<Icon name="next" size={20} /></Link>
              : <div key={u.id} className="item">{words}</div>;
          })}
        </div>
        <MyAccount />
      </div>
    </OfficeFrame>
  );
}
