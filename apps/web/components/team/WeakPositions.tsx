import Link from 'next/link';
import type { Card } from '@scoutlens/shared';
import { PercentileBar } from '@/components/pitch/PercentileBar';
import { searchHref } from '@/lib/team-params';
import { strings } from '@/lib/strings';
import { num, str } from './read';

const STATUS_STYLE: Record<string, string> = {
  weak: 'border-negative/60 text-negative',
  typical: 'border-line text-ink-muted',
  strong: 'border-positive/60 text-positive',
};

/**
 * Position groups ranked weakest first. Each row states its status in words and links to the
 * player search pre-filtered to that group (PLAN section 8, row 4.5): the point of finding a weak
 * group is to look for players who would fix it.
 */
export function WeakPositions({ card, comp }: { card: Card; comp: string }) {
  const T = strings.teams.weak;
  return (
    <ul data-testid="weak-positions" className="space-y-3">
      {card.rows.map((r, i) => {
        const percentile = num(r.weighted_percentile);
        const label = str(r.label, str(r.position_group));
        const status = str(r.status, 'typical');
        const search = r.search && typeof r.search === 'object' ? (r.search as Record<string, unknown>) : null;
        const pos = str(search?.pos, str(r.position_group));
        return (
          <li key={`${pos}-${i}`} className="space-y-1">
            <PercentileBar
              label={label}
              percentile={percentile}
              display={percentile === null ? undefined : `${T.percentile(percentile)} · ${T.minutes(num(r.minutes) ?? 0)}`}
            />
            <div className="flex flex-wrap items-center gap-2 pl-1 text-xs">
              <span className={`rounded border px-1.5 py-0.5 ${STATUS_STYLE[status] ?? STATUS_STYLE['typical']}`}>
                {T.status[status as keyof typeof T.status] ?? status}
              </span>
              {r.outlier === true && <span className="text-ink-muted">{T.outlier}</span>}
              {pos && (
                <Link
                  href={searchHref({ pos, comp })}
                  aria-label={T.findAria(label)}
                  className="ml-auto text-brand-500 hover:underline"
                >
                  {T.find(label)}
                </Link>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
