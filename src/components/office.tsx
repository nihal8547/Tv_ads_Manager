'use client';

import Link from 'next/link';
import { useState } from 'react';
import { createTenant, openTenant, resetMember, updateTenant } from '@/app/actions';
import { BASIC_PRICE, CURRENCY, dayWords, money, payState } from '@/shared/billing';
import type { TenantRow } from '@/server/tenants';
import { ErrorLine, LinkNote, Segment, Sheet, Stepper, useAct } from './act';
import { PayChip } from './pay-chip';
import { Icon, StatusChip } from './ui';

type Made = Parameters<typeof LinkNote>[0]['result'];

export function TenantList({ tenants, day }: { tenants: TenantRow[]; day: string }) {
  const [find, setFind] = useState('');
  const [only, setOnly] = useState<'all' | 'due'>('all');
  const owes = (t: TenantRow) => ['due', 'soon'].includes(payState(t, day));
  const due = tenants.filter(owes).length;
  const word = find.trim().toLowerCase();
  const list = tenants.filter((t) => only === 'all' || owes(t)).filter((t) => !word || t.name.toLowerCase().includes(word) || t.admin?.includes(word));
  return (
    <>
      {tenants.length > 0 && <div className="search"><Icon name="search" /><input className="input" aria-label="Search tenants" placeholder="Search tenants" value={find} onChange={(e) => setFind(e.target.value)} /></div>}
      {(due > 0 || only === 'due') && <Segment label="Which tenants" value={only} options={[['all', 'All'], ['due', `To collect (${due})`]]} onChange={setOnly} />}
      {!tenants.length && <div className="empty"><h2>No restaurants yet</h2><p>Add the first one. Its admin gets a login of their own.</p></div>}
      {tenants.length > 0 && !list.length && <p className="note">{word ? `Nothing matches "${find}".` : 'Everyone has paid.'}</p>}
      {list.length > 0 && (
        <>
          <div className="cards body" style={{ padding: 0, flex: 'none' }}>
            {list.map((t) => (
              <Link key={t.id} className="card item" href={`/admin/tenants/${t.id}`}>
                <div className="grow"><div className="name big">{t.name}</div><div className="note">{t.connected} of {t.screenLimit} screens connected{t.paidUntil && t.price ? <><br />Paid until {dayWords(t.paidUntil)}</> : null}</div></div>
                {t.status === 'active' ? <PayChip state={payState(t, day)} /> : <StatusChip status={t.status} />}<Icon name="next" size={20} />
              </Link>
            ))}
          </div>
          <div className="table">
            <table>
              <thead><tr><th scope="col">Tenant</th><th scope="col">Admin</th><th scope="col">Screens</th><th scope="col">Ads</th><th scope="col">Monthly</th><th scope="col">Payment</th><th scope="col">Status</th><th scope="col">Action</th></tr></thead>
              <tbody>{list.map((t) => (
                <tr key={t.id}><th scope="row">{t.name}</th><td>{t.admin}</td><td>{t.connected} of {t.screenLimit}</td><td>{t.ads}</td><td>{t.price === null ? '' : money(t.price, t.currency)}</td><td><PayChip state={payState(t, day)} />{t.paidUntil && t.price ? <div className="note">until {dayWords(t.paidUntil)}</div> : null}</td><td><StatusChip status={t.status} /></td><td><Link href={`/admin/tenants/${t.id}`} aria-label={`Manage ${t.name}`}>Manage</Link></td></tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

export function AddTenant() {
  const { busy, error, run } = useAct();
  const [limit, setLimit] = useState(5);
  const [made, setMade] = useState<{ id: number; login: Made } | null>(null);
  if (made) {
    return (
      <div className="body wide">
        <p className="good" role="status">The restaurant is ready.</p>
        <LinkNote result={made.login} />
        <div className="end"><Link className="btn main" href={`/admin/tenants/${made.id}`}>Open the restaurant</Link></div>
      </div>
    );
  }
  return (
    <form className="body wide" onSubmit={async (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const v = (k: string) => String(f.get(k) ?? '');
      const done = await run(() => createTenant({ name: v('name'), adminName: v('adminName'), adminEmail: v('adminEmail'), price: v('price'), screenLimit: limit }));
      if (done) setMade(done.data);
    }}>
      <div className="field"><label htmlFor="name">Restaurant name</label><input className="input" id="name" name="name" maxLength={80} required /></div>
      <div className="field"><label htmlFor="adminName">Admin name</label><input className="input" id="adminName" name="adminName" maxLength={80} placeholder="Who manages this restaurant" required /></div>
      <div className="field"><label htmlFor="adminEmail">Admin email</label><input className="input" id="adminEmail" name="adminEmail" type="email" autoCapitalize="none" placeholder="name@restaurant.com" required /></div>
      <div className="field"><span className="label">Screen limit</span><Stepper value={limit} min={1} max={200} unit={['screen', 'screens']} onChange={setLimit} /></div>
      <div className="field"><label htmlFor="price">Price for one month ({CURRENCY})</label><input className="input" id="price" name="price" inputMode="decimal" defaultValue={BASIC_PRICE} required /></div>
      <p className="note">The admin gets a link to set their password. Their data is stored apart from every other tenant.</p>
      <div className="end"><ErrorLine>{error}</ErrorLine><button className="btn main" disabled={busy}>Create tenant</button></div>
    </form>
  );
}

export function TenantActions({ tenant, admin }: { tenant: { id: number; name: string; status: 'active' | 'suspended'; screenLimit: number }; admin: number | null }) {
  const { busy, error, run } = useAct();
  const [sheet, setSheet] = useState<'' | 'limit' | 'name' | 'suspend'>('');
  const [limit, setLimit] = useState(tenant.screenLimit);
  const [name, setName] = useState(tenant.name);
  const [made, setMade] = useState<Made | null>(null);
  const close = () => setSheet('');
  const change = async (what: Parameters<typeof updateTenant>[1]) => { if (await run(() => updateTenant(tenant.id, what))) close(); };
  return (
    <>
      <form action={openTenant.bind(null, tenant.id)}><button className="btn main" style={{ width: '100%' }}><Icon name="place" />Open as this restaurant</button></form>
      <button type="button" className="btn" onClick={() => { setLimit(tenant.screenLimit); setSheet('limit'); }}>Change screen limit</button>
      <button type="button" className="btn" onClick={() => { setName(tenant.name); setSheet('name'); }}>Rename</button>
      {admin && <button type="button" className="btn" disabled={busy} onClick={async () => { const done = await run(() => resetMember(tenant.id, admin)); if (done) setMade(done.data); }}>New password link for the admin</button>}
      {made && <LinkNote result={made} />}
      <ErrorLine>{error}</ErrorLine>
      <div className="end">
        <div className="card pad">
          <p className="note">{tenant.status === 'active' ? 'Suspending stops the ads on every screen and blocks their logins. Nothing is deleted.' : 'Ads are stopped and logins are blocked. Everything is kept.'}</p>
          {tenant.status === 'active'
            ? <button type="button" className="btn danger" onClick={() => setSheet('suspend')}>Suspend tenant</button>
            : <button type="button" className="btn main" disabled={busy} onClick={() => change({ status: 'active' })}>Turn on again</button>}
        </div>
      </div>
      <Sheet open={sheet === 'limit'} onClose={close} title="Screen limit">
        <Stepper value={limit} min={1} max={200} unit={['screen', 'screens']} onChange={setLimit} />
        <p className="note">Screens they already have keep working when the limit is lower.</p>
        <button type="button" className="btn main" disabled={busy} onClick={() => change({ screenLimit: limit })}>Save limit</button>
        <button type="button" className="btn" onClick={close}>Cancel</button>
      </Sheet>
      <Sheet open={sheet === 'name'} onClose={close} title="Rename the restaurant">
        <input className="input" aria-label="Restaurant name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        <button type="button" className="btn main" disabled={busy} onClick={() => change({ name })}>Save name</button>
        <button type="button" className="btn" onClick={close}>Cancel</button>
      </Sheet>
      <Sheet open={sheet === 'suspend'} onClose={close} title={`Suspend ${tenant.name}?`}>
        <p>Every screen stops its ads now, and nobody there can sign in until you turn it on again.</p>
        <button type="button" className="btn main danger" disabled={busy} onClick={() => change({ status: 'suspended' })}>Suspend</button>
        <button type="button" className="btn" onClick={close}>Cancel</button>
      </Sheet>
    </>
  );
}
