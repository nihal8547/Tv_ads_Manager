import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ConnectScreen } from '@/components/screen-forms';
import { Head } from '@/components/ui';
import { requireTenant } from '@/server/auth';
import { listScreens } from '@/server/screens';
import { tvAddress } from '@/server/tv-address';

export const metadata: Metadata = { title: 'Connect a TV' };

export default async function Connect({ params }: { params: Promise<{ id: string; sid: string }> }) {
  const { id, sid } = await params;
  const { tenant } = await requireTenant(id, 'admin');
  const screen = (await listScreens(tenant.id)).find((s) => s.id === Number(sid)) ?? redirect(`/r/${tenant.id}/screens`);
  return <main className="phone"><Head title={screen.name} sub="Connect a TV" back={`/r/${tenant.id}/screens/${screen.id}`} /><ConnectScreen tenant={tenant.id} screen={screen} tvAddress={await tvAddress()} /></main>;
}
