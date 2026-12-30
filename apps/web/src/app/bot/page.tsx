import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/Logo';

export const metadata: Metadata = { title: 'About FlowPilotBot' };

/** The crawler's User-Agent links here. */
export default function BotPage() {
  return (
    <main className="mx-auto max-w-prose space-y-4 px-4 py-10">
      <Link href="/" className="mb-6 inline-block">
        <Logo />
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight">About FlowPilotBot</h1>
      <p>
        FlowPilotBot visits a website when a FlowPilot user asks for an audit of it. It loads the homepage and up to five
        linked pages, and checks that up to ten more links work. It waits between requests and does not submit forms.
      </p>
      <p>It follows robots.txt. To keep it away from your site, add this:</p>
      <pre className="overflow-x-auto rounded-md bg-wash p-4">{'User-agent: FlowPilotBot\nDisallow: /'}</pre>
    </main>
  );
}
