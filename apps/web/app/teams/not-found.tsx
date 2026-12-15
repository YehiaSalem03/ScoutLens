import { RouteNotFound } from '@/components/ui/RouteStates';
import { strings } from '@/lib/strings';

export default function NotFound() {
  return (
    <RouteNotFound
      title={strings.ui.route.teamNotFoundTitle}
      href="/teams"
      linkLabel={strings.ui.route.backTeams}
    />
  );
}
