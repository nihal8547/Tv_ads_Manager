import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AdEditor } from '@/components/ad-editor';
import { listAds } from '@/server/ads';
import { requireTenant } from '@/server/auth';
import { listScreens } from '@/server/screens';

export const metadata: Metadata = { title: 'Edit ad' };

export default async function EditAd({ params, searchParams }: { params: Promise<{ id: string; adId: string }>; searchParams: Promise<{ new?: string }> }) {
  const { id, adId } = await params;
  const { tenant } = await requireTenant(id);
  const ad = (await listAds(tenant.id)).find((a) => a.id === Number(adId)) ?? redirect(`/r/${tenant.id}/ads`);
  return <main className="phone"><AdEditor key={ad.id} tenant={tenant.id} ad={ad} screens={await listScreens(tenant.id)} isNew={Boolean((await searchParams).new)} /></main>;
}
