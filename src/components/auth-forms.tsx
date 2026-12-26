'use client';

import Link from 'next/link';
import { useState } from 'react';
import { changePassword, forgot, setPassword, signIn } from '@/app/actions';
import { ErrorLine, useAct } from './act';

const value = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) ?? '');

export function LoginForm({ next }: { next?: string }) {
  const { busy, error, run } = useAct();
  return (
    <form className="auth" onSubmit={(e) => {
      e.preventDefault();
      const f = e.currentTarget;
      void run(() => signIn({ email: value(f, 'email'), password: value(f, 'password'), next }));
    }}>
      <div className="field"><label htmlFor="email">Email</label><input className="input" id="email" name="email" type="email" autoComplete="username" autoCapitalize="none" placeholder="you@restaurant.com" required /></div>
      <div className="field"><label htmlFor="password">Password</label><input className="input" id="password" name="password" type="password" autoComplete="current-password" placeholder="Your password" required /></div>
      <ErrorLine>{error}</ErrorLine>
      <button className="btn main" disabled={busy}>{busy ? 'Signing in' : 'Sign in'}</button>
      <Link className="link" href="/forgot">Forgot password?</Link>
      <p className="note foot">Super Admin, restaurant admin and staff all sign in here.</p>
    </form>
  );
}

export function ForgotForm() {
  const { busy, error, run } = useAct();
  const [done, setDone] = useState(false);
  if (done) return <p className="good" role="status">If that email has a login, a link is on its way. It works for 2 hours.</p>;
  return (
    <form className="field" style={{ gap: 18 }} onSubmit={async (e) => {
      e.preventDefault();
      const email = value(e.currentTarget, 'email');
      if (await run(() => forgot({ email }))) setDone(true);
    }}>
      <div className="field"><label htmlFor="email">Email</label><input className="input" id="email" name="email" type="email" autoComplete="username" autoCapitalize="none" required /></div>
      <ErrorLine>{error}</ErrorLine>
      <button className="btn main" disabled={busy}>Send the link</button>
    </form>
  );
}

export function SetPasswordForm({ token }: { token: string }) {
  const { busy, error, run } = useAct();
  return (
    <form className="field" style={{ gap: 18 }} onSubmit={(e) => {
      e.preventDefault();
      const password = value(e.currentTarget, 'password');
      void run(() => setPassword({ token, password }));
    }}>
      <div className="field"><label htmlFor="password">New password</label><input className="input" id="password" name="password" type="password" autoComplete="new-password" minLength={8} required /><p className="note">8 characters or more.</p></div>
      <ErrorLine>{error}</ErrorLine>
      <button className="btn main" disabled={busy}>Save and sign in</button>
    </form>
  );
}

export function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const { busy, error, run } = useAct();
  return (
    <form className="field" style={{ gap: 14 }} onSubmit={async (e) => {
      e.preventDefault();
      const f = e.currentTarget;
      const input = { old: value(f, 'old'), next: value(f, 'new') };
      if (await run(() => changePassword(input))) onDone();
    }}>
      <div className="field"><label htmlFor="old">Current password</label><input className="input" id="old" name="old" type="password" autoComplete="current-password" required /></div>
      <div className="field"><label htmlFor="new">New password</label><input className="input" id="new" name="new" type="password" autoComplete="new-password" minLength={8} required /><p className="note">8 characters or more. Other phones are signed out.</p></div>
      <ErrorLine>{error}</ErrorLine>
      <button className="btn main" disabled={busy}>Change password</button>
    </form>
  );
}
