import { PageSkeleton } from '@/components/ui/Skeleton';
import { strings } from '@/lib/strings';

export default function Loading() {
  return <PageSkeleton shape="league" label={strings.ui.loadingPage.league} />;
}
