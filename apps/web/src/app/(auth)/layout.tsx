import Link from 'next/link';
import { Logo } from '@/components/Logo';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md px-4 py-10 sm:py-20">
      <Link href="/" className="mb-10 inline-block">
        <Logo />
      </Link>
      <main>{children}</main>
    </div>
  );
}
