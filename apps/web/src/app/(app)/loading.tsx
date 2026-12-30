import { Skeleton } from '@/components/ui';

export default function Loading() {
  return (
    <div role="status" aria-label="Loading">
      <Skeleton className="mb-8 h-9 w-48" />
      <Skeleton className="mb-3 h-20" />
      <Skeleton className="mb-3 h-20" />
      <Skeleton className="h-20" />
    </div>
  );
}
