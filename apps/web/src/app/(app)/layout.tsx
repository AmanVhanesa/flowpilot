import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { getUser } from '@/lib/server';
import { LogoutButton, NavLink } from './Nav';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  return (
    <>
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 px-4 sm:px-6">
          <Link href="/websites" className="py-4">
            <Logo />
          </Link>
          <nav aria-label="Main" className="order-last -mx-3 flex w-full sm:order-none sm:mx-0 sm:w-auto">
            <NavLink href="/websites">Websites</NavLink>
            <NavLink href="/billing">Billing</NavLink>
            {user.role === 'admin' && <NavLink href="/admin">Admin</NavLink>}
          </nav>
          <div className="ml-auto flex items-center gap-4">
            <span className="hidden text-muted md:block">{user.email}</span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>
    </>
  );
}
