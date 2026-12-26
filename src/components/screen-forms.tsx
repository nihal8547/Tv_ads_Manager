'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { addScreen, connectScreen, deleteScreen, disconnectScreen, setAdOnScreen, updateScreen } from '@/app/actions';
import type { Orientation } from '@/db/schema';
import type { Ad } from '@/server/ads';
import type { ScreenRow } from '@/server/screens';
import { ErrorLine, Segment, Sheet, Switch, useAct } from './act';
import { ScreenStatus, TvPicture, useLive } from './live';
import { Scanner } from './scanner';
import { Head, Icon } from './ui';

const clean = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const CodeInput = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <div className="field"><label htmlFor="code">Or type the code</label>
    <input id="code" className="code" value={value} onChange={(e) => onChange(clean(e.target.value))} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} /></div>
);
const SHAPES: [Orientation, string][] = [['landscape', 'Landscape'], ['portrait', 'Portrait']];

export function AddScreen({ tenant, tvAddress, code: first }: { tenant: number; tvAddress: string; code: string }) {
  const router = useRouter();
  const { busy, error, run, setError } = useAct();
  const [name, setName] = useState('');
  const [orientation, setOrientation] = useState<Orientation>('landscape');
  const [code, setCode] = useState(clean(first));
  const [scanning, setScanning] = useState(false);
  const save = async (withCode: string) => {
    const made = await run(() => addScreen(tenant, { name, orientation, code: withCode || undefined }));
    if (made) router.replace(`/r/${tenant}/screens/${made.data}`);
  };
  return (
    <>
      <div className="body wide">
        <div className="field"><label htmlFor="name">Screen name</label><input id="name" className="input" value={name} maxLength={40} placeholder="Main hall, Counter, Entrance" onChange={(e) => setName(e.target.value)} /></div>
        <div className="field"><span className="label">How is the TV mounted?</span><Segment label="TV mounting" value={orientation} options={SHAPES} onChange={setOrientation} /></div>
        <div className="field" style={{ gap: 14 }}>
          <h2 style={{ fontSize: 19 }}>Connect the TV</h2>
          <p style={{ color: 'var(--mute)' }}>Open <b style={{ color: 'var(--ink)' }}>{tvAddress}</b> on the TV. It shows a QR code and a short code.</p>
          <button type="button" className="btn main" onClick={() => (name.trim() ? setScanning(true) : setError('Give the screen a name first.'))}><Icon name="qr" />Scan the QR code</button>
          <CodeInput value={code} onChange={setCode} />
        </div>
        <div className="end">
          <ErrorLine>{error}</ErrorLine>
          <button type="button" className="btn main" disabled={busy || code.length < 6} onClick={() => save(code)}>Connect {name.trim() || 'the TV'}</button>
          <button type="button" className="link" disabled={busy} onClick={() => save('')}>Add it now, connect the TV later</button>
        </div>
      </div>
      {scanning && <Scanner title={name.trim()} sub="Connect this screen" onClose={() => setScanning(false)} onCode={(c) => { setScanning(false); setCode(c); void save(c); }} />}
    </>
  );
}

export function ConnectScreen({ tenant, screen, tvAddress }: { tenant: number; screen: ScreenRow; tvAddress: string }) {
  const router = useRouter();
  const { busy, error, run } = useAct();
  const [code, setCode] = useState('');
  const [scanning, setScanning] = useState(true);
  const save = async (c: string) => {
    if (await run(() => connectScreen(tenant, screen.id, c))) router.replace(`/r/${tenant}/screens/${screen.id}`);
  };
  const keeps = `${screen.name} keeps its own ads and settings.`;
  return (
    <>
      <div className="body wide">
        <p>Open <b>{tvAddress}</b> on the TV, then scan or type the code it shows. {keeps}</p>
        <button type="button" className="btn" onClick={() => setScanning(true)}><Icon name="qr" />Scan the QR code</button>
        <CodeInput value={code} onChange={setCode} />
        <div className="end">
          <ErrorLine>{error}</ErrorLine>
          <button type="button" className="btn main" disabled={busy || code.length < 6} onClick={() => save(code)}>Connect {screen.name}</button>
        </div>
      </div>
      {scanning && <Scanner title={screen.name} sub="Connect this screen" note={keeps} onClose={() => setScanning(false)} onCode={(c) => { setScanning(false); setCode(c); void save(c); }} />}
    </>
  );
}

/** Opened by the phone's own camera from the QR on a TV: choose which screen it is. */
export function ChooseScreen({ tenant, screens, code }: { tenant: number; screens: ScreenRow[]; code: string }) {
  const router = useRouter();
  const { busy, error, run } = useAct();
  return (
    <div className="body">
      <ErrorLine>{error}</ErrorLine>
      {screens.map((s) => (
        <button key={s.id} type="button" className="card item" style={{ textAlign: 'left' }} disabled={busy} onClick={async () => { if (await run(() => connectScreen(tenant, s.id, code))) router.replace(`/r/${tenant}/screens/${s.id}`); }}>
          <span className="grow"><span className="name big">{s.name}</span><br /><span className="note">{s.connected ? 'Has a TV now. This TV takes its place.' : 'Not connected'}</span></span><Icon name="next" size={20} />
        </button>
      ))}
      <div className="end"><Link className="btn main" href={`/r/${tenant}/screens/new?code=${code}`}><Icon name="plus" />New screen</Link></div>
    </div>
  );
}

export function ScreenDetail({ tenant, screen, ads }: { tenant: number; screen: ScreenRow; ads: Ad[] }) {
  const router = useRouter();
  const found = useLive()?.find((s) => s.id === screen.id);
  const live = screen.connected ? found : undefined;
  const { busy, error, run } = useAct();
  const [sheet, setSheet] = useState<'' | 'rename' | 'disconnect' | 'delete'>('');
  const [name, setName] = useState(screen.name);
  const title = (id: number | null | undefined) => ads.find((a) => a.id === id)?.title;
  const close = () => setSheet('');
  const wide = screen.orientation === 'landscape';
  const quiet = !screen.connected ? 'No TV connected' : !live?.online ? 'TV is off' : live.showName ? 'Your restaurant name' : 'Black screen';
  const connect = `/r/${tenant}/screens/${screen.id}/connect`;
  return (
    <>
      <Head title={screen.name} sub="Screen" back={`/r/${tenant}/screens`}><ScreenStatus connected={screen.connected} id={screen.id} /></Head>
      <div className="body" style={{ gap: 14 }}>
        {!screen.connected && <Link className="btn main" href={connect}><Icon name="qr" />Connect a TV</Link>}
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <TvPicture ad={live?.online ? ads.find((a) => a.id === live.now) : undefined} orientation={screen.orientation} height={wide ? 200 : 300} quiet={quiet} large />
        </div>
        {live?.online && <div className="between" style={{ fontSize: 15 }}><span className="name">Now: {title(live.now) ?? (live.showName ? 'Restaurant name' : 'Black screen')}</span>{title(live.next) && <span className="note">Next: {title(live.next)}</span>}</div>}
        <ErrorLine>{error}</ErrorLine>
        <Segment label="Screen shape" value={screen.orientation} options={SHAPES} onChange={(orientation) => run(() => updateScreen(tenant, screen.id, { orientation }))} />
        {!wide && (
          <button type="button" className="btn small" disabled={busy} onClick={() => run(() => updateScreen(tenant, screen.id, { turn: screen.turn === 90 ? 270 : screen.turn === 270 ? 0 : 90 }))}>
            <Icon name="rotate" size={18} />Wrong way round on the TV? Turn it
          </button>
        )}
        {ads.length > 0 && (
          <>
            <h2 style={{ marginTop: 4 }}>Ads on this screen</h2>
            <div className="card lines">
              {ads.map((ad) => (
                <div key={ad.id} className="between" style={{ padding: '4px 6px 4px 16px' }}>
                  <span className="grow">{ad.title}{!ad.enabled && <span className="note"> (turned off)</span>}</span>
                  <Switch label={`${ad.title} on ${screen.name}`} checked={ad.allScreens || ad.screens.includes(screen.id)} disabled={busy} onChange={(on) => run(() => setAdOnScreen(tenant, ad.id, screen.id, on))} />
                </div>
              ))}
            </div>
          </>
        )}
        <div className="end">
          <div className="row">
            <button type="button" className="btn small" onClick={() => { setName(screen.name); setSheet('rename'); }}>Rename</button>
            {screen.connected && <button type="button" className="btn small danger" onClick={() => setSheet('disconnect')}>Disconnect</button>}
            <button type="button" className="btn small danger" onClick={() => setSheet('delete')}>Delete</button>
          </div>
          {screen.connected && <Link className="btn" href={connect}><Icon name="qr" />Connect another TV</Link>}
        </div>
      </div>
      <Sheet open={sheet === 'rename'} onClose={close} title="Rename this screen">
        <input className="input" aria-label="Screen name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        <ErrorLine>{error}</ErrorLine>
        <button type="button" className="btn main" disabled={busy} onClick={async () => { if (await run(() => updateScreen(tenant, screen.id, { name }))) close(); }}>Save name</button>
        <button type="button" className="btn" onClick={close}>Cancel</button>
      </Sheet>
      <Sheet open={sheet === 'disconnect'} onClose={close} title={`Disconnect ${screen.name}?`}>
        <p>Ads stop on this TV and it shows a new code. The screen keeps its ads and settings.</p>
        <button type="button" className="btn main danger" disabled={busy} onClick={async () => { if (await run(() => disconnectScreen(tenant, screen.id))) close(); }}>Disconnect</button>
        <button type="button" className="btn" onClick={close}>Keep it connected</button>
      </Sheet>
      <Sheet open={sheet === 'delete'} onClose={close} title={`Delete ${screen.name}?`}>
        <p>Its TV is disconnected. Your ads stay. This cannot be undone.</p>
        <button type="button" className="btn main danger" disabled={busy} onClick={async () => { if (await run(() => deleteScreen(tenant, screen.id))) router.replace(`/r/${tenant}/screens`); }}>Delete screen</button>
        <button type="button" className="btn" onClick={close}>Keep it</button>
      </Sheet>
    </>
  );
}

export function ScreenList({ tenant, screens, ads }: { tenant: number; screens: ScreenRow[]; ads: Ad[] }) {
  const live = useLive();
  return screens.map((s) => {
    const now = live?.find((l) => l.id === s.id);
    return (
      <Link key={s.id} className="card item" style={{ padding: '12px 14px' }} href={`/r/${tenant}/screens/${s.id}`}>
        <span style={{ width: 118, height: 72, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
          <TvPicture ad={now?.online ? ads.find((a) => a.id === now.now) : undefined} orientation={s.orientation} height={s.orientation === 'landscape' ? 66 : 72} quiet="" />
        </span>
        <span className="grow">
          <span className="name big">{s.name}</span><br />
          <span className="note">{s.connected ? (s.orientation === 'landscape' ? 'Landscape' : 'Portrait') : 'Tap to connect its TV'}</span>
          <span style={{ display: 'block', paddingTop: 6 }}><ScreenStatus connected={s.connected} id={s.id} /></span>
        </span>
      </Link>
    );
  });
}
