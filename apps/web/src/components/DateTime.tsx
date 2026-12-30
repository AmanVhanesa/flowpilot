'use client';

import { useSyncExternalStore } from 'react';

const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
const noop = () => () => {};

/** The server doesn't know the visitor's time zone, so it writes UTC and the browser takes over. */
export function DateTime({ value, dateOnly }: { value: string; dateOnly?: boolean }) {
  const inBrowser = useSyncExternalStore(noop, () => true, () => false);
  const format = dateOnly ? ({ day: 'numeric', month: 'long', year: 'numeric' } as const) : options;
  const text = new Date(value).toLocaleString('en-GB', inBrowser ? format : { ...format, timeZone: 'UTC' });
  return <time dateTime={value}>{text}</time>;
}
