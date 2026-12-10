import { percentileColor, PERCENTILE_RAMP } from '@/lib/chart-theme';
import { strings } from '@/lib/strings';
import { TermHint } from './TermHint';

/**
 * A 0-100 percentile as a bar with quartile ticks: the one percentile bar in the app. The
 * number is always printed beside the bar; the shade only picks a step on the sequential ramp
 * (low = muted, high = brand), it never carries the value. `null` (pool too small) is stated as
 * "n/a", never drawn as an empty bar that would read as "worst in the league".
 */
export function PercentileBar({
  label,
  percentile,
  display,
  term,
}: {
  label: string;
  percentile: number | null;
  /** The raw figure shown after the percentile, e.g. "0.42 per 90". */
  display?: string;
  /** Glossary key for the label, e.g. a metric id. */
  term?: string;
}) {
  const known = percentile !== null;
  const text = known ? String(Math.round(percentile)) : strings.home.noPercentile;
  return (
    <div
      // A meter must carry a value; with no percentile it is a plain labelled figure instead.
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
      className="flex items-center gap-2 text-xs"
    >
      <span className="w-28 shrink-0 truncate text-ink-muted sm:w-36" title={label}>
        {term ? <TermHint term={term}>{label}</TermHint> : label}
      </span>
      <span className="relative h-2 flex-1 rounded bg-surface-raised">
        <span
          className="block h-2 rounded"
          style={{
            width: `${known ? Math.max(0, Math.min(100, percentile)) : 0}%`,
            background: percentileColor(percentile),
          }}
        />
        {[25, 50, 75].map((t) => (
          <span
            key={t}
            aria-hidden="true"
            className="absolute top-0 h-2 w-px bg-canvas/60"
            style={{ left: `${t}%` }}
          />
        ))}
      </span>
      <span className="num w-8 shrink-0 text-right text-ink">{text}</span>
      {display && <span className="num w-24 shrink-0 text-ink-muted sm:w-28">{display}</span>}
    </div>
  );
}

/** Explains the percentile colours once per view: five steps, low to high, plus the rule. */
export function PercentileLegend() {
  const L = strings.ui.percentileLegend;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
      <span>{L.low}</span>
      <span role="img" aria-label={L.label} className="flex overflow-hidden rounded">
        {PERCENTILE_RAMP.map((c) => (
          <span key={c} className="block h-2 w-6" style={{ background: c }} />
        ))}
      </span>
      <span>{L.high}</span>
      <span>{L.note}</span>
    </div>
  );
}
