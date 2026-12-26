import type { Metadata } from 'next';
import { AddTenant } from '@/components/office';
import { OfficeFrame } from '@/components/office-frame';
import { Head } from '@/components/ui';
import { requireSuper } from '@/server/auth';

export const metadata: Metadata = { title: 'Add tenant' };

export default async function NewTenant() {
  await requireSuper();
  return <OfficeFrame now="Tenants" nav={false}><Head title="Add tenant" back="/admin" /><AddTenant /></OfficeFrame>;
}
