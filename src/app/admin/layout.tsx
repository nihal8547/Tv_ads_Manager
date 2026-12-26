import type { ReactNode } from 'react';
import { requireSuper } from '@/server/auth';

export default async function Layout({ children }: { children: ReactNode }) {
  await requireSuper();
  return children;
}
