import type { NarrationResult } from '@/lib/api';
import { strings } from '@/lib/strings';

/**
 * Flags text whose figures deserve a second look: `Low sample` (a cited figure rests on few
 * minutes). Says nothing when confidence is ok or not rated, so the badge stays a warning rather
 * than decoration. The reason comes from the API.
 */
export function ConfidenceBadge({
  confidence,
  reason,
}: {
  confidence: NarrationResult['confidence'];
  reason?: string;
}) {
  if (confidence !== 'low_sample') return null;
  return (
    <span
      title={reason}
      data-testid="confidence-badge"
      data-confidence={confidence}
      className="inline-block rounded-full border border-line px-2 py-0.5 text-xs font-medium text-ink-muted"
    >
      {strings.ai.confidence.lowSample}
    </span>
  );
}
