import type { Metadata } from 'next';
import { SetPasswordForm } from '@/components/auth-forms';
import { Head } from '@/components/ui';
import { linkOwner } from '@/server/accounts';

export const metadata: Metadata = { title: 'Set your password' };

export default async function SetPassword({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const owner = await linkOwner(token);
  return (
    <main className="phone">
      <Head title={owner ? 'Set your password' : 'This link no longer works'} sub={owner?.email} />
      <div className="body wide">{owner ? <SetPasswordForm token={token} /> : <p>It has expired or was already used. Ask for a new one.</p>}</div>
    </main>
  );
}
