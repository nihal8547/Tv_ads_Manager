import Link from 'next/link';
import type { ReactNode } from 'react';
import { signOut } from '@/app/actions';
import { Icon, Logo, Nav, officeTabs } from './ui';

export const OfficeFrame = ({ now, full, nav = true, children }: { now: string; full?: boolean; nav?: boolean; children: ReactNode }) => (
  <div className="office">
    <aside className="side">
      <Logo width={150} />
      <strong>TV Ads Manager</strong>
      {officeTabs.map((t) => <Link key={t.href} href={t.href} aria-current={t.label === now ? 'page' : undefined}><Icon name={t.icon} />{t.label}</Link>)}
      <form action={signOut}><button><Icon name="out" />Sign out</button></form>
    </aside>
    <main className={full ? 'full with-nav' : 'with-nav'}>
      {children}
      {nav && <Nav tabs={officeTabs} now={now} />}
    </main>
  </div>
);
