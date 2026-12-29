import { BALL_SPEED } from '@scoutlens/shared';
import Link from 'next/link';
import type { SimilarResult, SimilarRow } from '@/lib/api';
import { quicknessWords } from '@/lib/charts/standing';
import { displayName } from '@/lib/format';
import { strings } from '@/lib/strings';
import { MagnetToken } from '@/components/ui/MagnetToken';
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
  if (!d) return null;
  if (d.metric_id === BALL_SPEED.id) {
    return strings.similar.quickerDifference(d.higher === 'target' ? targetName : displayName(row));
  }
  return strings.similar.differenceText(d.label, d.higher, targetName, displayName(row));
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

/**
 * Ranked neighbours as a bench of magnets: each row is a link to that player (the name is the
 * stretched link), with its score, the strengths it shares and the biggest difference. Comparing
 * sits above the stretched link so both stay clickable.
 */
export function SimilarList({ result }: { result: SimilarResult }) {
  return (
    <ol className="grid gap-2" aria-label={strings.similar.title(displayName(result))}>
      {result.results.map((row) => {
        const difference = explainDifference(row, displayName(result));
        const strengths = rankShared(row.shared_strengths);
        // Speed reads as a sentence of its own: it is not one of the stats in the list.
        const bothQuick = strengths.some((d) => d.metric_id === BALL_SPEED.id);
        const shared = strengths.filter((d) => d.metric_id !== BALL_SPEED.id);
        const speed = row.speed_on_ball;
        return (
          <li
            key={`${row.player_id}-${row.comp_season}`}
            data-testid="similar-row"
            data-demo={`similar-${row.player_id}`}
            className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-4 rounded-board px-3 py-3 transition-colors duration-(--dur-1) hover:bg-slate"
          >
            <MagnetToken name={displayName(row)} tone="blue" size="lg" label="" />
            <div className="min-w-0 space-y-1">
              <Link
                href={`/players/${row.player_id}?comp=${encodeURIComponent(row.comp_season)}`}
                className="block text-lg font-bold after:absolute after:inset-0 after:content-[''] sm:truncate"
              >
                {displayName(row)}
              </Link>
              <p className="text-sm text-chalk-2">
                {strings.similar.meta(row.team_name, row.age_at_start, row.minutes)}
              </p>
              <RoleBadge label={row.role_label} />
              {shared.length === 0 ? (
                !bothQuick && <p className="text-base text-chalk-2">{strings.similar.noShared}</p>
              ) : (
                <div className="flex flex-wrap items-baseline gap-x-2 text-base">
                  <span className="text-chalk-2">{strings.similar.shared}:</span>
                  <ul className="flex flex-wrap gap-x-3">
                    {shared.map((d) => (
                      <li key={d.metric_id}>{d.label}</li>
                    ))}
                  </ul>
                </div>
              )}
              {bothQuick && <p className="text-base">{strings.similar.bothQuick}</p>}
              {difference && (
                <p className="text-sm text-chalk-2">
                  <span>{strings.similar.difference}: </span>
                  <span>{difference}</span>
                </p>
              )}
              {speed && (
                <p className="num text-sm text-chalk-2">
                  {strings.similar.paceRow(
                    quicknessWords(speed.percentile, speed.pool_size, strings.similar.pacePool),
                  )}
                </p>
              )}
              <p className="text-sm">
                <Link
                  href={compareHref(result.player_id, row, result.comp_season)}
                  data-demo={`compare-${row.player_id}`}
                  className="relative z-10 underline hover:no-underline"
                >
                  {strings.similar.compareWith(displayName(row))}
                </Link>
              </p>
            </div>
            <p className="type-display num text-right text-lg">
              <span className="sr-only">{strings.similar.scoreLabel}: </span>
              {strings.similar.score(row.score)}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
