import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/auth-forms';
import { Logo } from '@/components/ui';
import { currentUser } from '@/server/auth';

export const metadata: Metadata = { title: 'Sign in' };

/** Three screens, each with a different ad. */
const Art = () => (
  <div className="art" aria-hidden="true">
    <div style={{ flex: 16 }}><svg viewBox="0 0 160 90"><rect width="160" height="90" fill="#F6B42C" /><circle cx="112" cy="45" r="34" fill="#fff" /><circle cx="112" cy="45" r="26" fill="#FFE8A8" /><path d="M98 38c8-9 26-7 28 6 1 11-10 18-19 13l-8 8" fill="none" stroke="#A6451B" strokeWidth="9" strokeLinecap="round" /><path d="M14 36h42M14 52h30" stroke="#3B1605" strokeWidth="8" strokeLinecap="round" /></svg></div>
    <div style={{ flex: 16 }}><svg viewBox="0 0 160 90"><rect width="160" height="90" fill="#D6EA6A" /><path d="M92 20h42l-6 60h-30z" fill="#fff" /><path d="M95 40h37l-4 36h-29z" fill="#8CC21F" /><circle cx="132" cy="22" r="14" fill="#5E9A12" /><circle cx="132" cy="22" r="10" fill="#E9F7B5" /><path d="M14 36h38M14 52h28" stroke="#1F3A0C" strokeWidth="8" strokeLinecap="round" /></svg></div>
    <div style={{ flex: 7 }}><svg viewBox="0 0 90 150"><rect width="90" height="150" fill="#F7B7C8" /><circle cx="36" cy="66" r="15" fill="#FFF6EC" /><circle cx="54" cy="68" r="14" fill="#D8386B" /><path d="M20 76h50l-8 56H28z" fill="#fff" /><path d="M23 92h44l-3 18H26z" fill="#F0719A" /><path d="M14 22h40M14 38h28" stroke="#5C1331" strokeWidth="8" strokeLinecap="round" /></svg></div>
  </div>
);

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await currentUser()) redirect('/');
  const { next } = await searchParams;
  return (
    <main className="phone">
      <div className="brand"><Logo width={150} /><Art /><h1>TV Ads Manager</h1><p>Run your restaurant screens from your phone.</p></div>
      <LoginForm next={next} />
    </main>
  );
}
