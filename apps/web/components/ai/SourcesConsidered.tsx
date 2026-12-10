import type { NarrationResult } from '@/lib/api';
import { strings } from '@/lib/strings';

/**
 * A collapsed list of every figure the model was offered, so a reader can see what the text was
 * and was not built from. Figures the text cites are marked.
 */
export function SourcesConsidered({
  considered,
  citedIds,
}: {
  considered: NarrationResult['considered'];
  citedIds: ReadonlySet<string>;
}) {
  if (considered.length === 0) return null;
  return (
    <details className="mt-1 text-xs text-ink-muted" data-testid="sources-considered">
      <summary className="cursor-pointer">{strings.ai.sources.summary(considered.length)}</summary>
      <ul className="mt-1 space-y-0.5">
        {considered.map((c) => (
          <li key={c.id} data-cited={citedIds.has(c.id) ? 'true' : undefined}>
            {c.label}: <span className="text-ink">{c.display}</span>
            {citedIds.has(c.id) && <span> ({strings.ai.sources.cited})</span>}
          </li>
        ))}
      </ul>
    </details>
  );
}
