import type { Metadata } from 'next';
import { AddScreen } from '@/components/screen-forms';
import { Head } from '@/components/ui';
import { requireTenant } from '@/server/auth';
import { tvAddress } from '@/server/tv-address';

export const metadata: Metadata = { title: 'Add screen' };

export default async function NewScreen({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ code?: string }> }) {
  const { tenant } = await requireTenant((await params).id, 'admin');
  return <main className="phone"><Head title="Add screen" back={`/r/${tenant.id}/screens`} /><AddScreen tenant={tenant.id} tvAddress={await tvAddress()} code={(await searchParams).code ?? ''} /></main>;
}
