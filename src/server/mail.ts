import nodemailer from 'nodemailer';

export const canMail = () => Boolean(process.env.SMTP_URL && process.env.MAIL_FROM && process.env.APP_URL);
export const appUrl = () => (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');

let transport: ReturnType<typeof nodemailer.createTransport> | undefined;

/** Sends a password link. False when the server has no email, or it did not go out. */
export async function mailLink(to: string, link: string, first: boolean): Promise<boolean> {
  if (!canMail()) return false;
  transport ??= nodemailer.createTransport(process.env.SMTP_URL!);
  try {
    await transport.sendMail({
      from: process.env.MAIL_FROM,
      to,
      subject: first ? 'Your TV Ads Manager login' : 'Set a new password for TV Ads Manager',
      text: first
        ? `You can now manage your restaurant TVs from your phone.\n\nSet your password here:\n${link}\n\nThe link works for 7 days.`
        : `Set a new password here:\n${link}\n\nThe link works for 2 hours. If you did not ask for it, ignore this email.`,
    });
    return true;
  } catch (err) {
    console.error('Email was not sent:', (err as Error).message);
    return false;
  }
}
