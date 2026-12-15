import { PageSkeleton } from '@/components/ui/Skeleton';
import { strings } from '@/lib/strings';

export default function Loading() {
  return <PageSkeleton shape="home" label={strings.ui.loadingPage.home} />;
}
