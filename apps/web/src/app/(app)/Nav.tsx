'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const current = usePathname().startsWith(href);
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      className={`flex min-h-11 items-center border-b-2 px-3 sm:min-h-15 ${
        current ? 'border-teal font-semibold' : 'border-transparent text-muted hover:text-ink'
      }`}
    >
      {children}
    </Link>
  );
}

export function LogoutButton() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      className="min-h-11 font-medium hover:underline disabled:opacity-55"
      onClick={async () => {
        setBusy(true);
        await api('POST', '/auth/logout').catch(() => {});
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full load drops cached data
        window.location.assign('/login');
      }}
    >
      Log out
    </button>
  );
}
