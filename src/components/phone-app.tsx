'use client';

import { useEffect, useState } from 'react';

type InstallEvent = Event & { prompt: () => Promise<unknown> };
let ready: InstallEvent | null = null;

export function PhoneApp() {
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => {});
    const keep = (e: Event) => {
      e.preventDefault();
      ready = e as InstallEvent;
      window.dispatchEvent(new Event('can-install'));
    };
    window.addEventListener('beforeinstallprompt', keep);
    return () => window.removeEventListener('beforeinstallprompt', keep);
  }, []);
  return null;
}

export function InstallButton() {
  const [installed, setInstalled] = useState(true);
  const [help, setHelp] = useState('');
  useEffect(() => setInstalled(matchMedia('(display-mode: standalone)').matches || 'standalone' in navigator && Boolean((navigator as { standalone?: boolean }).standalone)), []);
  if (installed) return null;
  return (
    <>
      <button type="button" className="btn" onClick={async () => {
        if (ready) {
          await ready.prompt();
          ready = null;
        } else {
          setHelp(/iphone|ipad/i.test(navigator.userAgent)
            ? 'In Safari, tap the Share button, then "Add to Home Screen".'
            : 'Open the browser menu and tap "Install app" or "Add to Home screen".');
        }
      }}>Install app on this phone</button>
      {help && <p className="good" role="status">{help}</p>}
    </>
  );
}
