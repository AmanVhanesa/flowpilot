'use client';

import { Button } from '@/components/ui';

export default function AppError({ retry }: { error: Error; retry: () => void }) {
  return (
    <div className="py-16 text-center">
      <h1 className="text-2xl font-semibold">This page could not be loaded</h1>
      <p className="mx-auto mt-2 mb-6 max-w-md text-muted">
        The server did not answer. If it has been idle it may take up to a minute to wake up.
      </p>
      <Button onClick={() => retry()}>Try again</Button>
    </div>
  );
}
