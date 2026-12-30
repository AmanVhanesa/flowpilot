import type { Metadata } from 'next';
import { getUser, load } from '@/lib/server';
import type { RunPage, WebsiteDetail } from '@/lib/types';
import { WebsiteView } from './WebsiteView';

export const metadata: Metadata = { title: 'Audit report' };

export default async function WebsitePage({ params }: PageProps<'/websites/[id]'>) {
  const { id } = await params;
  const [user, { website }, runs] = await Promise.all([
    getUser(),
    load<{ website: WebsiteDetail }>(`/websites/${id}`),
    load<RunPage>(`/websites/${id}/runs?page=1`),
  ]);
  return <WebsiteView key={id} plan={user.plan} initialWebsite={website} initialRuns={runs} />;
}
