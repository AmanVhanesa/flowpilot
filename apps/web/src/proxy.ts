import { type NextRequest, NextResponse } from 'next/server';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';

/**
 * Server components can't set cookies, so an expired access token is renewed
 * here, before the page renders. This is only about convenience: the API checks
 * every request itself.
 */
export async function proxy(request: NextRequest) {
  if (request.cookies.has('fp_access')) return NextResponse.next();

  const refreshToken = request.cookies.get('fp_refresh')?.value;
  if (!refreshToken) return toLogin(request);

  const renewed = await fetch(`${API_URL}/api/auth/refresh`, {
    method: 'POST',
    headers: { cookie: `fp_refresh=${refreshToken}` },
  }).catch(() => null);
  // API down or still waking up: let the page show its error screen instead of logging people out.
  if (!renewed) return NextResponse.next();
  if (!renewed.ok) return toLogin(request);

  // Hand the new cookies to the page being rendered and to the browser.
  const setCookies = renewed.headers.getSetCookie();
  for (const line of setCookies) {
    const [pair = ''] = line.split(';');
    const split = pair.indexOf('=');
    request.cookies.set(pair.slice(0, split), pair.slice(split + 1));
  }
  const response = NextResponse.next({ request: { headers: request.headers } });
  for (const line of setCookies) response.headers.append('set-cookie', line);
  return response;
}

function toLogin(request: NextRequest) {
  const url = new URL('/login', request.url);
  url.searchParams.set('next', request.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/websites/:path*', '/billing/:path*', '/checkout/:path*', '/admin/:path*'],
};
