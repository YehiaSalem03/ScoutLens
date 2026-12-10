import type { NarrationResult } from '@/lib/api';
import { strings } from '@/lib/strings';

/**
 * Flags text whose figures deserve a second look: `Low sample` (a cited figure rests on few
 * minutes) or `Not rated` (nothing is rated against peers). Says nothing when confidence is ok,
 * so the badge stays a warning rather than decoration. The reason comes from the API.
 */
export function ConfidenceBadge({
  confidence,
  reason,
}: {
  confidence: NarrationResult['confidence'];
  reason?: string;
}) {
  if (confidence === 'ok') return null;
  const label =
    confidence === 'low_sample' ? strings.ai.confidence.lowSample : strings.ai.confidence.notRated;
  return (
    <span
      title={reason}
      data-testid="confidence-badge"
      data-confidence={confidence}
      className="inline-block rounded-full border border-line px-2 py-0.5 text-xs font-medium text-ink-muted"
    >
      {label}
    </span>
  );
}
