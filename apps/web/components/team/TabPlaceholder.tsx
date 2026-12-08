import { EmptyState } from '@/components/ui/EmptyState';
import { strings } from '@/lib/strings';

/**
 * A tab whose feature ships later. It states what the tab will do and why it is not available,
 * rather than hiding the tab: the page then shows the whole product honestly (same rule as the
 * disabled navigation items).
 */
export function TabPlaceholder({ kind }: { kind: 'whatif' | 'investigate' }) {
  const copy = kind === 'whatif' ? strings.teams.whatIf : strings.teams.investigate;
  return (
    <div data-testid={`tab-${kind}`}>
      <EmptyState title={`${copy.title}: ${strings.teams.comingLabel}`}>{copy.body}</EmptyState>
    </div>
  );
}
