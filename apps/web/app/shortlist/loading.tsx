import { PageSkeleton } from '@/components/ui/Skeleton';

/** The page reads browser storage, so it has no shape of its own. This stops the home skeleton showing here. */
export default function Loading() {
  return <PageSkeleton />;
}
