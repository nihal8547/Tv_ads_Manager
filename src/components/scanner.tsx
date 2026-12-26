'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui';

/** Takes the TV code out of what the QR holds: a link ending in ?code=K7M4P2. */
export const codeIn = (text: string) => /[?&]code=([A-Z0-9]{6})\b/i.exec(text)?.[1].toUpperCase() ?? null;

export function Scanner({ title, sub, note, onCode, onClose }: { title: string; sub: string; note?: string; onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const found = useRef(onCode);
  found.current = onCode;
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setProblem('The camera only works on the secure (https) address. Type the code instead.');
      const { default: jsQR } = await import('jsqr');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
      } catch (err) {
        return setProblem((err as Error).name === 'NotAllowedError' ? 'Camera is blocked. Allow it for this site in your browser settings, or type the code instead.' : 'No camera was found. Type the code instead.');
      }
      const v = video.current;
      if (stopped || !v) return stream.getTracks().forEach((t) => t.stop());
      v.srcObject = stream;
      await v.play().catch(() => {});
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      const look = () => {
        if (stopped) return;
        if (v.videoWidth) {
          const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
          canvas.width = Math.round(v.videoWidth * scale);
          canvas.height = Math.round(v.videoHeight * scale);
          ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
          const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = codeIn(jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })?.data ?? '');
          if (code) {
            return found.current(code);
          }
        }
        timer = setTimeout(look, 150);
      };
      look();
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="scanner" role="dialog" aria-modal="true" aria-label="Scan the QR code on the TV">
      <header className="head has-back">
        <button type="button" className="icon-btn" style={{ color: '#fff' }} aria-label="Back" onClick={onClose}><Icon name="back" /></button>
        <div className="title"><h1>{title}</h1><div className="note">{sub}</div></div>
      </header>
      <div className="view">
        {problem ? <p role="alert">{problem}</p> : (
          <>
            <div className="lens">
              <video ref={video} muted playsInline />
              <svg aria-hidden="true" viewBox="0 0 300 300" fill="none" stroke="#F6B42C" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"><path d="M5 60V22A17 17 0 0122 5h38M240 5h38a17 17 0 0117 17v38M295 240v38a17 17 0 01-17 17h-38M60 295H22a17 17 0 01-17-17v-38" /></svg>
            </div>
            <p>Point your camera at the QR code on the TV.</p>
          </>
        )}
      </div>
      <div className="foot">
        {note && <p className="note" style={{ textAlign: 'center' }}>{note}</p>}
        <button type="button" className="btn" onClick={onClose}>Type the code instead</button>
      </div>
    </div>
  );
}
