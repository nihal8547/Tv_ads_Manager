import Link from 'next/link';
import type { ReactNode } from 'react';

const PATHS = {
  ads: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 15l5-4 4 3 3-2 6 4" /></>,
  tv: <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8" /></>,
  team: <><circle cx="9" cy="8" r="3.5" /><path d="M2.500 20c.5-4 3-6 6.500-6s6 2 6.500 6M16 5a3.500 3.500 0 010 6.500M18 14.500c2 .8 3.200 2.600 3.500 5.500" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  back: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  grip: <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth="3" />,
  edit: <path d="M4 20l1-4L16 5l3 3L8 19z" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  video: <><rect x="3" y="6" width="12" height="12" rx="2" /><path d="M15 11l6-4v10l-6-4z" /></>,
  rotate: <path d="M4 12a8 8 0 1014-5l-2-2M16 1v5h5" />,
  qr: <><rect x="4" y="4" width="6" height="6" /><rect x="14" y="4" width="6" height="6" /><rect x="4" y="14" width="6" height="6" /><path d="M14 14h2v2M20 14v6h-6" /></>,
  place: <path d="M4 10l1.500-5h13L20 10M4 10h16M5 10v10h14V10M10 20v-6h4v6" />,
  replace: <path d="M4 8h13l-3-3M20 16H7l3 3" />,
  log: <path d="M5 4h14v16H5zM9 9h6M9 13h6" />,
  search: <><circle cx="11" cy="11" r="6.500" /><path d="M16 16l4.500 4.500" /></>,
  out: <path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" />,
};
export type IconName = keyof typeof PATHS;

export const Icon = ({ name, size = 22 }: { name: IconName; size?: number }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}>
    {PATHS[name]}
  </svg>
);

/** The company logo is white, so it always sits on dark blue. */
export const Logo = ({ width = 76 }: { width?: number }) => (
  <span className="logo"><img src="/brand/webbea-white.png" width={width} height={Math.round((width * 122) / 445)} alt="Webbea Software Design" /></span>
);

export const Head = ({ title, sub, back, children }: { title: string; sub?: string; back?: string; children?: ReactNode }) => (
  <header className={back ? 'head has-back' : 'head'}>
    {back && <Link className="icon-btn" href={back} aria-label="Back"><Icon name="back" /></Link>}
    <div className="title">
      <h1>{title}</h1>
      {sub && <div className="sub">{sub}</div>}
    </div>
    {children}
    {!back && <Logo />}
  </header>
);

export type Tab = { icon: IconName; label: string; href: string };
export const tenantTabs = (id: number, admin: boolean): Tab[] => [
  { icon: 'ads', label: 'Ads', href: `/r/${id}/ads` },
  ...(admin ? [{ icon: 'tv' as const, label: 'Screens', href: `/r/${id}/screens` }] : []),
  { icon: 'team', label: 'Settings', href: `/r/${id}/settings` },
];
export const officeTabs: Tab[] = [
  { icon: 'place', label: 'Tenants', href: '/admin' },
  { icon: 'team', label: 'Admins', href: '/admin/admins' },
  { icon: 'log', label: 'Activity', href: '/admin/activity' },
];

export const Nav = ({ tabs, now }: { tabs: Tab[]; now: string }) => (
  <nav className="nav" aria-label="Main">
    {tabs.map((t) => (
      <Link key={t.href} href={t.href} aria-current={t.label === now ? 'page' : undefined}>
        <span><Icon name={t.icon} /></span>
        {t.label}
      </Link>
    ))}
  </nav>
);

export const StatusChip = ({ status }: { status: 'active' | 'suspended' }) =>
  status === 'active' ? <span className="chip">Active</span> : <span className="chip bad">Suspended</span>;
