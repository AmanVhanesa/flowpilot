import 'server-only';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import type { User } from './types';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';

/** Fetches from the API on behalf of the visitor while rendering on the server. */
export async function load<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}/api${path}`, {
    headers: { cookie: (await cookies()).toString() },
    cache: 'no-store',
  });
  if (res.ok) return res.json();
  if (res.status === 401 || res.status === 403) redirect('/login');
  if (res.status === 404) notFound();
  throw new Error(`API answered ${res.status} for ${path}`);
}

/** Cached per request, so the layout and the page can both ask. */
export const getUser = cache(async () => (await load<{ user: User }>('/auth/me')).user);

export async function isLoggedIn(): Promise<boolean> {
  const jar = await cookies();
  if (!jar.has('fp_access')) return false;
  const res = await fetch(`${API_URL}/api/auth/me`, { headers: { cookie: jar.toString() }, cache: 'no-store' }).catch(
    () => null,
  );
  return res?.ok ?? false;
}
