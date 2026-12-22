import { TUNABLES, type Card } from '@scoutlens/shared';
import { PercentileBar } from '@/components/ui/PercentileBar';
import { signed } from '@/lib/format';
import { strings } from '@/lib/strings';

/** One row of the `report_metrics` card. Null means absent, never 0. */
export interface MetricRow {
  metric_id: string;
  label: string;
  family: keyof typeof strings.report.themes;
  unit: string;
  kind: 'per90' | 'rate';
  percentile: number | null;
  percentile_lo: number | null;
  percentile_hi: number | null;
  estimated: boolean;
  per90: number | null;
  total: number | null;
  raw_per90: number | null;
  sample: number | null;
  sample_label: string | null;
  noisy: boolean;
}

const T = strings.report;

// Label on its own line on a phone; five columns from 640px and on paper.
const GRID =
  'grid grid-cols-[minmax(0,1fr)_2.5rem_4.25rem_6.75rem] items-center gap-x-2 sm:grid-cols-[12.5rem_minmax(0,1fr)_2.5rem_4.25rem_6.5rem] print:grid-cols-[12.5rem_minmax(0,1fr)_2.5rem_4.25rem_6.5rem]';
const LABEL = 'col-span-full min-w-0 sm:col-span-1 print:col-span-1';

const amount = (value: number): string =>
  Number.isInteger(value) ? value.toLocaleString('en-US') : value.toFixed(1);

/** The raw figure behind the rank; a count with no per-90 falls back to its season total. */
function figureText(row: MetricRow, totals: boolean): string {
  if (row.kind === 'rate') return row.total === null ? T.noRank : `${row.total.toFixed(1)}%`;
  if (totals) {
    if (row.total === null) return T.noRank;
    return row.metric_id === 'gk_goals_prevented' ? signed(row.total, 1) : amount(row.total);
  }
  if (row.per90 === null) return row.total === null ? T.noRank : T.inTotal(amount(row.total));
  const value =
    row.metric_id === 'gk_goals_prevented' ? signed(row.per90, 2) : row.per90.toFixed(2);
  return row.raw_per90 === null ? value : `${value} (${T.raw(row.raw_per90.toFixed(2))})`;
}

/** The line under a label: how thin the evidence is. */
function sampleText(
  row: MetricRow,
  minutes: number,
  totals: boolean,
  conceded: number | null,
): string | null {
  const faced = row.metric_id === 'gk_goals_prevented';
  if (!row.noisy && !totals && !faced) return null;
  const parts = [
    row.sample === null || !row.sample_label ? null : `${row.sample} ${row.sample_label}`,
    faced && conceded !== null ? T.conceded(conceded) : null,
    row.noisy && !totals ? T.minutes(minutes) : null,
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

function Row({
  row,
  minutes,
  totals,
  conceded,
}: {
  row: MetricRow;
  minutes: number;
  totals: boolean;
  conceded: number | null;
}) {
  const sample = sampleText(row, minutes, totals, conceded);
  const name = (
    <>
      <span className="block">{row.label}</span>
      {sample && <span className="block text-chalk-2">{sample}</span>}
    </>
  );
  if (totals) {
    return (
      <li className="flex justify-between gap-3 py-0.5">
        <span className="min-w-0">{name}</span>
        <span className="num shrink-0">{figureText(row, true)}</span>
      </li>
    );
  }
  const { percentile, percentile_lo: lo, percentile_hi: hi } = row;
  const weak =
    percentile !== null && percentile <= TUNABLES.player.highlightWeaknessPercentile.value;
  return (
    <li data-testid="report-metric" className={`${GRID} py-0.5`}>
      <span className={LABEL}>{name}</span>
      <span className="flex min-w-0">
        {percentile !== null && (
          // `rank` keeps the meter to the bar: the number sits in its own column, with its "~".
          <PercentileBar
            compact
            rank
            label={row.estimated ? T.estimateLabel(row.label) : row.label}
            percentile={percentile}
            tone={weak ? 'weak' : 'normal'}
            interval={lo === null || hi === null ? null : { lo, hi }}
            className="w-full"
          />
        )}
      </span>
      <span className="num text-end">
        <span className="sr-only">{T.columns.percentileLong} </span>
        {percentile === null ? T.noRank : `${row.estimated ? '~' : ''}${Math.round(percentile)}`}
      </span>
      <span className="num text-end text-chalk-2">
        <span className="sr-only">{T.columns.range} </span>
        {lo === null || hi === null ? T.rangeNone : T.range(Math.round(lo), Math.round(hi))}
      </span>
      <span className="num text-end">
        <span className="sr-only">{T.columns.figure} </span>
        {figureText(row, false)}
      </span>
    </li>
  );
}

/** The chosen metrics under small theme headings; season totals only for a very short season. */
export function MetricTable({ card, conceded }: { card: Card; conceded: number | null }) {
  const rows = card.rows as unknown as MetricRow[];
  const totals = card.meta.mode === 'totals';
  const minutes = Number(card.meta.minutes ?? 0);
  const themes = [...new Set(rows.map((r) => r.family))];
  return (
    <div className="text-sm leading-tight">
      {!totals && (
        <div aria-hidden="true" className={`${GRID} border-b border-line pb-1 text-chalk-2`}>
          <span className="hidden sm:block print:block">{T.columns.metric}</span>
          <span />
          <span className="text-end">{T.columns.percentile}</span>
          <span className="text-end">{T.columns.range}</span>
          <span className="text-end">{T.columns.figure}</span>
        </div>
      )}
      {totals && (
        <p aria-hidden="true" className="flex justify-end border-b border-line pb-1 text-chalk-2">
          {T.columns.total}
        </p>
      )}
      {themes.map((theme) => (
        <section key={theme} className="pt-1.5">
          <h3 className="font-semibold text-chalk-2">{T.themes[theme]}</h3>
          <ul>
            {rows
              .filter((r) => r.family === theme)
              .map((r) => (
                <Row
                  key={r.metric_id}
                  row={r}
                  minutes={minutes}
                  totals={totals}
                  conceded={conceded}
                />
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
