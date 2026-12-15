import { PageSkeleton } from '@/components/ui/Skeleton';
import { strings } from '@/lib/strings';

export default function Loading() {
  return <PageSkeleton shape="team" label={strings.ui.loadingPage.team} />;
}
