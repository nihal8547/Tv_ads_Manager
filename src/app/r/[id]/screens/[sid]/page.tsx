import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ScreenDetail } from '@/components/screen-forms';
import { listAds } from '@/server/ads';
import { requireTenant } from '@/server/auth';
import { listScreens } from '@/server/screens';

export const metadata: Metadata = { title: 'Screen' };

export default async function Screen({ params }: { params: Promise<{ id: string; sid: string }> }) {
  const { id, sid } = await params;
  const { tenant } = await requireTenant(id, 'admin');
  const screen = (await listScreens(tenant.id)).find((s) => s.id === Number(sid)) ?? redirect(`/r/${tenant.id}/screens`);
  return <main className="phone"><ScreenDetail tenant={tenant.id} screen={screen} ads={await listAds(tenant.id)} /></main>;
}
