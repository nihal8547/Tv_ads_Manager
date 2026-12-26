'use client';

import { useState } from 'react';
import { addMember, removeMember, resetMember, signOut, updateMember, updateSettings } from '@/app/actions';
import type { Member } from '@/server/accounts';
import { ErrorLine, LinkNote, Segment, Sheet, Switch, useAct } from './act';
import { ChangePasswordForm } from './auth-forms';
import { InstallButton } from './phone-app';
import { Icon } from './ui';

type Made = Parameters<typeof LinkNote>[0]['result'];
type Role = Member['role'];
const ROLES: [Role, string][] = [['staff', 'Ads only'], ['admin', 'Everything']];

export function Team({ tenant, me, members }: { tenant: number; me: number; members: Member[] }) {
  const { busy, error, run, setError } = useAct();
  const [sheet, setSheet] = useState<'add' | Member | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [role, setRole] = useState<Role>('staff');
  const [sure, setSure] = useState(false);
  const open = (what: 'add' | Member) => {
    setMade(null);
    setSure(false);
    setError('');
    setRole(what === 'add' ? 'staff' : what.role);
    setSheet(what);
  };
  const close = () => setSheet(null);
  const person = sheet && sheet !== 'add' ? sheet : null;
  return (
    <>
      <div className="card lines">
        {members.map((m) => (
          <div key={m.id} className="between" style={{ padding: '10px 6px 10px 16px' }}>
            <div className="grow">
              <div className="name">{m.name || m.email}{m.id === me && ' (you)'}</div>
              <div className="note" style={{ overflowWrap: 'anywhere' }}>{m.email}<br />{m.role === 'admin' ? 'Admin' : 'Staff: ads only'}{!m.ready && ', password not set yet'}</div>
            </div>
            <button type="button" className="icon-btn" aria-label={`Change ${m.name || m.email}`} onClick={() => open(m)}><Icon name="edit" /></button>
          </div>
        ))}
        <div style={{ padding: '8px 16px' }}><button type="button" className="link" onClick={() => open('add')}><Icon name="plus" size={20} />Add a login</button></div>
      </div>

      <Sheet open={sheet === 'add'} onClose={close} title={made ? 'Login added' : 'Add a login'}>
        {made ? <><LinkNote result={made} /><button type="button" className="btn main" onClick={close}>Done</button></> : (
          <form className="field" style={{ gap: 14 }} onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const done = await run(() => addMember(tenant, { name: String(f.get('name')), email: String(f.get('email')), role }));
            if (done) setMade(done.data);
          }}>
            <div className="field"><label htmlFor="name">Name</label><input className="input" id="name" name="name" maxLength={80} required /></div>
            <div className="field"><label htmlFor="email">Email</label><input className="input" id="email" name="email" type="email" autoCapitalize="none" required /></div>
            <div className="field"><span className="label">What can they change?</span><Segment label="What can they change?" value={role} options={ROLES} onChange={setRole} /></div>
            <ErrorLine>{error}</ErrorLine>
            <button className="btn main" disabled={busy}>Add login</button>
            <button type="button" className="btn" onClick={close}>Cancel</button>
          </form>
        )}
      </Sheet>

      <Sheet open={Boolean(person)} onClose={close} title={person?.name || person?.email || ''}>
        {person && (made ? <><LinkNote result={made} /><button type="button" className="btn main" onClick={close}>Done</button></> : (
          <>
            <div className="field"><span className="label">What can they change?</span><Segment label="What can they change?" value={role} options={ROLES} onChange={async (v) => { if (await run(() => updateMember(tenant, person.id, v))) setRole(v); }} /></div>
            <ErrorLine>{error}</ErrorLine>
            <button type="button" className="btn" disabled={busy} onClick={async () => { const done = await run(() => resetMember(tenant, person.id)); if (done) setMade(done.data); }}>New password link</button>
            <button type="button" className={sure ? 'btn main danger' : 'btn danger'} disabled={busy} onClick={async () => { if (!sure) return setSure(true); if (await run(() => removeMember(tenant, person.id))) close(); }}>{sure ? 'Tap again to remove this login' : 'Remove login'}</button>
            <button type="button" className="btn" onClick={close}>Close</button>
          </>
        ))}
      </Sheet>
    </>
  );
}

/** What a screen does when there is no ad left for it. */
export function SpareScreens({ tenant, showName, allowRepeat }: { tenant: number; showName: boolean; allowRepeat: boolean }) {
  const [name, setName] = useState(showName);
  const [repeat, setRepeat] = useState(allowRepeat);
  const { error, run } = useAct();
  return (
    <>
      <h2 style={{ margin: '4px 4px 0' }}>When there are fewer ads than screens</h2>
      <div className="card lines">
        <div className="between" style={{ padding: '12px 8px 12px 16px' }}>
          <div className="grow"><div className="name">Show restaurant name</div><div className="note">{name ? 'On: a screen without an ad shows the logo and your restaurant name.' : 'Off: a screen without an ad shows only the logo.'}</div></div>
          <Switch label="Show restaurant name" checked={name} onChange={async (v) => { setName(v); if (!(await run(() => updateSettings(tenant, { showName: v })))) setName(!v); }} />
        </div>
        <div className="between" style={{ padding: '12px 8px 12px 16px' }}>
          <div className="grow"><div className="name">Repeat ads</div><div className="note">{repeat ? 'On: two screens may show the same ad at the same time.' : 'Off: the same ad is never on two screens at the same time.'}</div></div>
          <Switch label="Repeat ads" checked={repeat} onChange={async (v) => { setRepeat(v); if (!(await run(() => updateSettings(tenant, { allowRepeat: v })))) setRepeat(!v); }} />
        </div>
      </div>
      <ErrorLine>{error}</ErrorLine>
    </>
  );
}

export function MyAccount() {
  const [open, setOpen] = useState(false);
  const [changed, setChanged] = useState(false);
  return (
    <>
      <InstallButton />
      <button type="button" className="btn" onClick={() => setOpen(true)}>Change password</button>
      {changed && <p className="good" role="status">Your password is changed.</p>}
      <div className="end"><form action={signOut}><button className="btn danger" style={{ width: '100%' }}>Sign out</button></form></div>
      <Sheet open={open} onClose={() => setOpen(false)} title="Change password">
        <ChangePasswordForm onDone={() => { setChanged(true); setOpen(false); }} />
        <button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button>
      </Sheet>
    </>
  );
}
