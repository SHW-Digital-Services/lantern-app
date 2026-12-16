import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getCrmAccess } from '@/lib/crm-server';
import CrmClient from './crm-client';

export const runtime = 'nodejs';

export default async function CrmPage() {
  await connection();
  const access = await getCrmAccess();
  if (!access.ok && access.status === 401) redirect('/sign-in?next=/admin/crm');
  if (!access.ok && access.status === 403) redirect('/');
  if (!access.ok) throw new Error(access.error);
  return <CrmClient />;
}
