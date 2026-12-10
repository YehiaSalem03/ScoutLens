import Link from 'next/link';
import type { SimilarResult, SimilarRow } from '@/lib/api';
import { displayName } from '@/lib/format';
import { strings } from '@/lib/strings';
import { RoleBadge } from './RoleBadge';

type Dimension = SimilarRow['shared_strengths'][number];

/** Shared strengths shown per row; the API already caps at three, the UI states its own cap. */
const SHARED_SHOWN = 3;

/**
 * The strongest shared strengths first. "Shared" is limited by the weaker of the two players,
 * so a metric where one is at +3 and the other at +0.8 ranks by 0.8: it is only as shared as
 * its smaller side. Ties fall back to the label so the order never flickers between renders.
 */
export function rankShared(dimensions: readonly Dimension[]): Dimension[] {
  return [...dimensions]
    .sort(
      (a, b) =>
        Math.min(b.z_target, b.z_other) - Math.min(a.z_target, a.z_other) ||
        a.label.localeCompare(b.label),
    )
    .slice(0, SHARED_SHOWN);
}

/** One sentence for the biggest difference, naming who is higher. */
export function explainDifference(row: SimilarRow, targetName: string): string | null {
  const d = row.biggest_difference;
  return d ? strings.similar.differenceText(d.label, d.higher, targetName, displayName(row)) : null;
}

/** The filters that are actually shaping the list, in words, for the "no matches" message. */
export function describeActiveFilters(filters: SimilarResult['filters']): string[] {
  const f = strings.similar.filterDescribed;
  return [
    filters.max_age !== null ? f.maxAge(filters.max_age) : null,
    filters.max_minutes !== null ? f.maxMinutes(filters.max_minutes) : null,
    filters.other_comps_only.applied ? f.otherComps : null,
  ].filter((x): x is string => x !== null);
}

function compareHref(targetId: number, other: SimilarRow, comp: string): string {
  const query = new URLSearchParams({ ids: `${targetId},${other.player_id}` });
  // Only pin a season when both are in it; across seasons each player keeps their own.
  if (other.comp_season === comp) query.set('comp', comp);
  return `/compare?${query.toString().replace(/%2C/g, ',')}`;
}

/** Ranked neighbours, each with its score, three shared strengths and the biggest difference. */
export function SimilarList({ result }: { result: SimilarResult }) {
  return (
    <ol className="space-y-3" aria-label={strings.similar.title(displayName(result))}>
      {result.results.map((row) => {
        const difference = explainDifference(row, displayName(result));
        return (
          <li
            key={`${row.player_id}-${row.comp_season}`}
            data-testid="similar-row"
            className="rounded-lg border border-line bg-surface p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <Link
                  href={`/players/${row.player_id}?comp=${encodeURIComponent(row.comp_season)}`}
                  className="font-medium text-brand-500 hover:underline"
                >
                  {displayName(row)}
                </Link>
                <p className="text-xs text-ink-muted">
                  {strings.similar.meta(row.team_name, row.age_at_start, row.minutes)}
                </p>
                <RoleBadge label={row.role_label} />
              </div>
              <p
                className="text-right text-sm tabular-nums"
                aria-label={`${strings.similar.scoreLabel}: ${strings.similar.score(row.score)}`}
              >
                <span className="font-semibold">{strings.similar.score(row.score)}</span>
              </p>
            </div>
            <dl className="mt-3 grid gap-3 text-sm md:grid-cols-2">
              <div>
                <dt className="text-xs text-ink-muted">{strings.similar.shared}</dt>
                <dd>
                  {row.shared_strengths.length === 0 ? (
                    <span className="text-ink-muted">{strings.similar.noShared}</span>
                  ) : (
                    <ul className="list-inside list-disc">
                      {rankShared(row.shared_strengths).map((d) => (
                        <li key={d.metric_id}>{d.label}</li>
                      ))}
                    </ul>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">{strings.similar.difference}</dt>
                <dd>{difference ?? <span className="text-ink-muted">–</span>}</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs">
              <Link
                href={compareHref(result.player_id, row, result.comp_season)}
                className="text-brand-500 hover:underline"
              >
                {strings.similar.compareWith(displayName(row))}
              </Link>
            </p>
          </li>
        );
      })}
    </ol>
  );
}
