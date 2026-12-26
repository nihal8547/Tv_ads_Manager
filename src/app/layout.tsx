import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { PhoneApp } from '@/components/phone-app';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'TV Ads Manager', template: '%s | TV Ads Manager' },
  description: 'Run your restaurant screens from your phone.',
  appleWebApp: { capable: true, title: 'TV Ads', statusBarStyle: 'default' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
  robots: { index: false },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0B5A49' };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <PhoneApp />
      </body>
    </html>
  );
}
