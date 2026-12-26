import type { Metadata } from 'next';
import { ForgotForm } from '@/components/auth-forms';
import { Head } from '@/components/ui';
import { canMail } from '@/server/mail';

export const metadata: Metadata = { title: 'Forgot password' };
export const dynamic = 'force-dynamic';

export default function Forgot() {
  return (
    <main className="phone">
      <Head title="Forgot password" back="/login" />
      <div className="body wide">
        {canMail()
          ? <><p>Enter your email. We send you a link to set a new password.</p><ForgotForm /></>
          : <p>Ask your restaurant admin for a new password link. If you are the admin, ask the person who set up your account.</p>}
      </div>
    </main>
  );
}
