const INTERVAL_NAMES: Record<number, string> = {
  15: 'Every 15 minutes',
  60: 'Hourly',
  360: 'Every 6 hours',
  1440: 'Daily',
  10080: 'Weekly',
};

export const INTERVALS = Object.keys(INTERVAL_NAMES).map(Number);
export const intervalName = (minutes: number) => INTERVAL_NAMES[minutes] ?? `Every ${minutes} minutes`;

export const pathOf = (url: string) => {
  const { pathname, search } = new URL(url);
  return pathname + search;
};

export const websitesAllowed = (max: number | null) =>
  max === null ? 'Unlimited websites' : max === 1 ? '1 website' : `${max} websites`;
