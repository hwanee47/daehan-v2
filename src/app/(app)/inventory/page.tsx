import { redirect } from 'next/navigation';
import { Container } from '@/components/layout/container';
import { createClient } from '@/lib/supabase/server';
import { InventoryManagement } from './inventory-management';

export default async function InventoryPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  return <main className="@container/workspace flex h-full min-h-0 flex-col overflow-hidden bg-background"><Container className="flex h-full min-h-0 flex-col py-5 @min-[640px]/workspace:py-6" size="full"><div className="min-h-0 flex-1"><InventoryManagement /></div></Container></main>;
}
