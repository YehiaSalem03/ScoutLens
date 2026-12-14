import { cn } from '@/components/ui/cn';
import { strings } from '@/lib/strings';
import { TermHint } from './TermHint';

/** Strength and the ordinary case fill magnet-blue; a weakness fills neutral. Never green. */
export type PercentileTone = 'normal' | 'weak';

/**
 * A 0-100 percentile as a bar: the one percentile bar in the app (Home rows, Compare, the profile,
 * team position strength). Slate-2 track, a magnet-blue or neutral fill, the figure in chalk. The
 * number is always printed, so the fill never carries the value. Below 480px the label sits on its
 * own line above the bar and is never cut off. `null` (pool too small) is stated as "n/a", never
 * drawn as an empty bar that would read as "worst in the league".
 */
export function PercentileBar({
  label,
  percentile,
  display,
  term,
  tone = 'normal',
  className,
}: {
  label: string;
  percentile: number | null;
  /** The raw figure shown after the percentile, e.g. "0.42 per 90". */
  display?: string | undefined;
  /** Glossary key for the label, e.g. a metric id. */
  term?: string;
  tone?: PercentileTone;
  className?: string;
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
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-1 text-sm min-[480px]:flex-nowrap',
        className,
      )}
    >
      <span className="w-full text-chalk min-[480px]:w-40 min-[480px]:shrink-0">
        {term ? <TermHint term={term}>{label}</TermHint> : label}
      </span>
      <span className="relative h-2 min-w-0 flex-1 rounded-token bg-slate-2">
        <span
          className={cn(
            'block h-2 rounded-token',
            tone === 'weak' ? 'bg-magnet-neutral' : 'bg-magnet-blue',
          )}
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

/** Says once per view what the bars mean. The fill is one colour, so there is no ramp to explain. */
export function PercentileLegend() {
  return <p className="text-sm text-chalk-2">{strings.ui.percentileLegend.note}</p>;
}
