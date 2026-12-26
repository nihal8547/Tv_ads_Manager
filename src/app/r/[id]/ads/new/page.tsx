import type { Metadata } from 'next';
import { Head } from '@/components/ui';
import { Uploader } from '@/components/uploader';
import { listAds } from '@/server/ads';
import { requireTenant } from '@/server/auth';

export const metadata: Metadata = { title: 'Add ad' };

export default async function NewAd({ params }: { params: Promise<{ id: string }> }) {
  const { tenant } = await requireTenant((await params).id);
  return <main className="phone"><Head title="Add ad" back={`/r/${tenant.id}/ads`} /><Uploader tenant={tenant.id} ads={await listAds(tenant.id)} /></main>;
}
