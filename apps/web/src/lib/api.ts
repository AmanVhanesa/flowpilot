/** Browser-side API client. */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

let refreshing: Promise<boolean> | null = null;

/** Many requests can fail at once when the access token runs out. They share one refresh. */
function refreshSession(): Promise<boolean> {
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST' })
    .then((res) => res.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

async function send(method: string, path: string, body: unknown): Promise<Response> {
  try {
    return await fetch(`/api${path}`, {
      method,
      ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, 'offline', 'Could not reach the server. Check your connection and try again.');
  }
}

export async function api<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  let res = await send(method, path, body);

  if (res.status === 401 && !path.startsWith('/auth/')) {
    if (!(await refreshSession())) {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full load drops cached data
      window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      return new Promise(() => {}); // the page is going away
    }
    res = await send(method, path, body);
  }

  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const { code = 'unknown', message = 'Something went wrong. Please try again.', fields } = data?.error ?? {};
    throw new ApiError(res.status, code, message, fields);
  }
  return data as T;
}

export const fetcher = <T>(path: string) => api<T>('GET', path);

export const messageOf = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Something went wrong. Please try again.';
