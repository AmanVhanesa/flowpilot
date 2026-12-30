import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getUser, load } from '@/lib/server';
import type { AdminUserPage } from '@/lib/types';
import { UserTable } from './UserTable';

export const metadata: Metadata = { title: 'Admin' };

export default async function AdminPage() {
  const user = await getUser();
  if (user.role !== 'admin') notFound();
  const initial = await load<AdminUserPage>('/admin/users?search=&page=1');
  return <UserTable initial={initial} ownId={user.id} />;
}
