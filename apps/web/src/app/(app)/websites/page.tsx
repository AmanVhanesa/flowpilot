import type { Metadata } from 'next';
import { getUser, load } from '@/lib/server';
import type { WebsiteWithRun } from '@/lib/types';
import { WebsiteList } from './WebsiteList';

export const metadata: Metadata = { title: 'Websites' };

export default async function WebsitesPage() {
  const [user, initial] = await Promise.all([getUser(), load<{ websites: WebsiteWithRun[] }>('/websites')]);
  return <WebsiteList plan={user.plan} initial={initial} />;
}
