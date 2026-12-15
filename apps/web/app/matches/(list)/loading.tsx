import { PageSkeleton } from '@/components/ui/Skeleton';
import { strings } from '@/lib/strings';

export default function Loading() {
  return <PageSkeleton shape="matches" label={strings.ui.loadingPage.matches} />;
}
