import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChooseScreen } from '@/components/screen-forms';
import { Head, Icon } from '@/components/ui';
import { myTenants } from '@/server/accounts';
import { currentUser, requireTenant } from '@/server/auth';
import { listScreens } from '@/server/screens';

export const metadata: Metadata = { title: 'Connect a TV' };

/** Where the QR on a TV leads when it is scanned with the phone's own camera. */
export default async function Connect({ searchParams }: { searchParams: Promise<{ code?: string; r?: string }> }) {
  const { code: given, r } = await searchParams;
  const code = (given ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/connect?code=${code}`)}`);
  if (!r && user.isSuperAdmin) {
    return (
      <main className="phone"><Head title="Connect a TV" back="/admin" />
        <div className="body"><p>Open the restaurant first, then go to Screens and type the code <b>{code}</b>.</p></div></main>
    );
  }
  const mine = (await myTenants(user)).filter((t) => t.status === 'active');
  const id = r ? Number(r) : mine.length === 1 ? mine[0].id : null;
  if (!id) {
    return (
      <main className="phone"><Head title="Which restaurant?" sub={`TV code ${code}`} back="/" />
        <div className="body">{mine.map((t) => <Link key={t.id} className="card item" href={`/connect?code=${code}&r=${t.id}`}><span className="grow name big">{t.name}</span><Icon name="next" size={20} /></Link>)}</div></main>
    );
  }
  const { tenant } = await requireTenant(id, 'admin');
  return (
    <main className="phone">
      <Head title="Which screen is this TV?" sub={`TV code ${code}`} back={`/r/${tenant.id}/screens`} />
      <ChooseScreen tenant={tenant.id} screens={await listScreens(tenant.id)} code={code} />
    </main>
  );
}
