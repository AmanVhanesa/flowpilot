import Link from 'next/link';
import { buttonClass } from '@/components/ui';

export default function NotFound() {
  return (
    <main className="px-4 py-24 text-center">
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <p className="mt-2 mb-6 text-muted">It may have been deleted, or the address is wrong.</p>
      <Link href="/websites" className={buttonClass()}>
        Go to your websites
      </Link>
    </main>
  );
}
