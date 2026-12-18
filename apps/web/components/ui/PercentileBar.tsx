import { Fill } from '@/components/motion/Fill';
import { cn } from '@/components/ui/cn';
import { strings } from '@/lib/strings';
import { termForLabel } from '@/lib/term-for';
import { TermInfo } from './TermHint';

/** The 80% range of a percentile, in percentile points. */
export interface PercentileInterval {
  lo: number;
  hi: number;
}

const clampPct = (n: number): number => Math.max(0, Math.min(100, n));

/**
 * The range as a 2px line with a cap at each end, in the text colour with a board-coloured ring so it
 * stays visible over both the blue fill and the track in either theme. Decorative: the same range is
 * in the meter's value text.
 */
function IntervalWhisker({ lo, hi }: PercentileInterval) {
  const a = clampPct(lo);
  const b = clampPct(hi);
  return (
    <span aria-hidden="true" data-interval="">
      <span
        className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-chalk ring-1 ring-board"
        style={{ left: `${a}%`, width: `${Math.max(0, b - a)}%` }}
      />
      {[a, b].map((x, i) => (
        <span
          key={i}
          className="absolute top-1/2 h-3.5 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-chalk ring-1 ring-board"
          style={{ left: `${x}%` }}
        />
      ))}
    </span>
  );
}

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
  sortedBy = false,
  rank = false,
  compact = false,
  interval,
  animate = false,
  className,
}: {
  label: string;
  percentile: number | null;
  /** The raw figure shown after the percentile, e.g. "0.42 per 90". */
  display?: string | undefined;
  /** Glossary key for the label, e.g. a metric id. */
  term?: string;
  tone?: PercentileTone;
  /** Marks the row a list is sorted by: a subtle highlight and a "Sorted by" tag. */
  sortedBy?: boolean;
  /**
   * The bar is a league rank, not a percentile: the 0-100 number is dropped and `display` (which
   * states the rank, e.g. "3rd of 20") is what a screen reader hears.
   */
  rank?: boolean;
  /**
   * Meter only, with no visible label and no "Sorted by" chip: for a table row whose column header
   * already names the metric. The label still names the meter for screen readers.
   */
  compact?: boolean;
  /** The 80% range of the percentile, drawn as a thin line with end caps over the bar. */
  interval?: PercentileInterval | null;
  /** The bar grows from empty to its value the first time it scrolls into view. */
  animate?: boolean;
  className?: string;
}) {
  const known = percentile !== null;
  const name = sortedBy ? strings.home.sortedByAria(label) : label;
  const text = known ? String(Math.round(percentile)) : strings.home.noPercentile;
  const info = term ?? termForLabel(label);
  if (compact) {
    return (
      <Meter
        known={known}
        name={name}
        percentile={percentile}
        rank={rank}
        display={display}
        tone={tone}
        text={text}
        interval={interval ?? null}
        animate={animate}
        compact
        className={cn('text-sm', className)}
      />
    );
  }
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-1 text-sm min-[480px]:flex-nowrap',
        sortedBy && 'rounded-token bg-slate-2 px-2 py-1 ring-1 ring-line-strong',
        className,
      )}
    >
      {/* The name is on the meter below; the (i) is a button, so it sits outside the meter. */}
      <span className="w-full text-chalk min-[480px]:w-40 min-[480px]:shrink-0">
        <span aria-hidden="true">
          {sortedBy && (
            <span className="block text-sm font-medium text-chalk-2">{strings.home.sortedBy}</span>
          )}
          {label}
        </span>
        {info && <TermInfo term={info} />}
      </span>
      <Meter
        known={known}
        name={name}
        percentile={percentile}
        rank={rank}
        display={display}
        tone={tone}
        text={text}
        interval={interval ?? null}
        animate={animate}
      />
    </div>
  );
}

function Meter({
  known,
  name,
  percentile,
  rank,
  display,
  tone,
  text,
  interval,
  animate,
  compact = false,
  className,
}: {
  known: boolean;
  name: string;
  percentile: number | null;
  rank: boolean;
  display: string | undefined;
  tone: PercentileTone;
  text: string;
  interval: PercentileInterval | null;
  animate: boolean;
  compact?: boolean;
  className?: string;
}) {
  const range = known && percentile !== null && interval ? interval : null;
  return (
    <div
      // A meter must carry a value; with no percentile it is a plain labelled figure instead.
      {...(known && percentile !== null
        ? {
            role: 'meter',
            'aria-label': name,
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-valuenow': percentile,
            'aria-valuetext':
              rank && display
                ? display
                : range
                  ? strings.profile.percentileRange(percentile, range.lo, range.hi)
                  : strings.profile.percentile(percentile),
          }
        : { role: 'img', 'aria-label': `${name}: ${strings.home.noPercentile}` })}
      className={cn('flex min-w-0 flex-1 items-center', compact ? 'gap-x-2' : 'gap-x-3', className)}
    >
      <span className="relative h-2 min-w-0 flex-1 rounded-token bg-slate-2">
        <Fill
          animate={animate}
          pct={known && percentile !== null ? percentile : 0}
          className={cn(
            'block h-2 rounded-token',
            tone === 'weak' ? 'bg-magnet-neutral' : 'bg-magnet-blue',
          )}
        />
        {range && <IntervalWhisker lo={range.lo} hi={range.hi} />}
      </span>
      {!rank && <span className="num w-8 shrink-0 text-end text-chalk">{text}</span>}
      {display && (
        <span
          className={cn(
            'num shrink-0 text-chalk-2',
            compact
              ? 'w-28 whitespace-nowrap'
              : rank
                ? 'w-36 min-[480px]:w-40'
                : 'w-24 min-[480px]:w-28',
          )}
        >
          {display}
        </span>
      )}
    </div>
  );
}

/** Says once per view what the bars mean. The fill is one colour, so there is no ramp to explain. */
export function PercentileLegend() {
  return <p className="text-sm text-chalk-2">{strings.ui.percentileLegend.note}</p>;
}
