import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Head, Icon } from '@/components/ui';
import { myTenants } from '@/server/accounts';
import { requireUser } from '@/server/auth';
import { signOut } from './actions';

/** Sends each person to their own place. */
export default async function Home() {
  const user = await requireUser();
  if (user.isSuperAdmin) redirect('/admin');
  const all = await myTenants(user);
  const open = all.filter((t) => t.status === 'active');
  if (open.length === 1) redirect(`/r/${open[0].id}/ads`);
  return (
    <main className="phone">
      <Head title={open.length ? 'Your restaurants' : 'Not open right now'} />
      <div className="body">
        {open.map((t) => <Link key={t.id} className="card item" href={`/r/${t.id}/ads`}><span className="grow name big">{t.name}</span><Icon name="next" size={20} /></Link>)}
        {!open.length && <p>{all.length ? `${all[0].name} is paused. Contact the person who set up your account.` : 'Your login is not part of any restaurant. Ask your restaurant admin to add you.'}</p>}
        <div className="end"><form action={signOut}><button className="btn danger" style={{ width: '100%' }}>Sign out</button></form></div>
      </div>
    </main>
  );
}
