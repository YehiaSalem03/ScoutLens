import { strings } from '@/lib/strings';

/** Strength and the ordinary case fill magnet-blue; a weakness fills neutral. Never green. */
export type MetricTone = 'normal' | 'weak';

/**
 * A percentile bar for the profile on the board's tokens: slate-2 track, a magnet-blue (or neutral)
 * fill and the figure in chalk. The number is always printed; the fill colour never carries the
 * value. Below 480px the label sits on its own line above the bar so it is never cut off.
 * `null` (pool too small) is a labelled "n/a", not an empty bar that would read as "worst".
 */
export function MetricBar({
  label,
  percentile,
  display,
  tone = 'normal',
}: {
  label: string;
  percentile: number | null;
  /** The raw figure shown after the percentile, e.g. "0.42 per 90". */
  display?: string | undefined;
  tone?: MetricTone;
}) {
  const known = percentile !== null;
  const text = known ? String(Math.round(percentile)) : strings.home.noPercentile;
  return (
    <div
      {...(known
        ? {
            role: 'meter',
            'aria-label': label,
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-valuenow': percentile,
            'aria-valuetext': strings.profile.percentile(percentile),
          }
        : { role: 'img', 'aria-label': `${label}: ${strings.home.noPercentile}` })}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm min-[480px]:flex-nowrap"
    >
      <span className="w-full text-chalk min-[480px]:w-40 min-[480px]:shrink-0">{label}</span>
      <span className="relative h-2 min-w-0 flex-1 rounded-token bg-slate-2">
        <span
          className={`block h-2 rounded-token ${tone === 'weak' ? 'bg-magnet-neutral' : 'bg-magnet-blue'}`}
          style={{ width: `${known ? Math.max(0, Math.min(100, percentile)) : 0}%` }}
        />
      </span>
      <span className="num w-8 shrink-0 text-end text-chalk">{text}</span>
      {display && (
        <span className="num w-24 shrink-0 text-chalk-2 min-[480px]:w-28">{display}</span>
      )}
    </div>
  );
}
