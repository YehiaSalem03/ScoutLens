/**
 * The position rating of a centre-back or a midfielder, inside the profile's card frame.
 *
 * The card reads top down as score, rank, who it is compared with, then the stats
 * in the order of their weight. The score is out of 100 and is never worded as a percentile; only
 * the single stats are percentiles, against the pool named above them. A player between midfield
 * roles gets both ranks side by side. The limits are the card's caveats, sent by the API.
 */
import type { Card } from '@scoutlens/shared';
import { PercentileBar } from '@/components/ui/PercentileBar';
import { cn } from '@/components/ui/cn';
import { strings } from '@/lib/strings';
import { termForLabel } from '@/lib/term-for';
import { MetricBar } from './MetricBar';

export interface RatingSummary {
  group: string;
  label: string;
  score: number;
  rank: number;
  /** "36 holding midfielders". */
  pool: string;
  /** A centre-back's Defending and On the ball; empty for a midfielder. */
  parts: { id: string; label: string; score: number | null }[];
}

interface Stat {
  group: string;
  part: string;
  id: string;
  label: string;
  weight: number;
  fewerIsBetter: boolean;
  percentile: number | null;
}

const number = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const objects = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? (v as Record<string, unknown>[]) : [];

/** The ratings of the card, the player's own group first; a malformed entry is dropped. */
export function readRatings(card: Card): RatingSummary[] {
  return objects(card.kpis).flatMap((k) => {
    const group = text(k.rating_group);
    const score = number(k.score);
    const rank = number(k.rank);
    if (!group || score === null || rank === null) return [];
    const parts = objects(k.parts).map((p) => ({
      id: text(p.id),
      label: text(p.label),
      score: number(p.score),
    }));
    return [{ group, label: text(k.label), score, rank, pool: text(k.pool_label), parts }];
  });
}

function readStats(card: Card): Stat[] {
  return objects(card.rows).flatMap((r) => {
    const id = text(r.metric_id);
    const weight = number(r.weight);
    if (!id || weight === null) return [];
    return [
      {
        group: text(r.rating_group),
        part: text(r.part_id),
        id,
        label: text(r.label),
        weight,
        fewerIsBetter: r.polarity === 'lower_better',
        percentile: number(r.percentile),
      },
    ];
  });
}

function Summary({ rating }: { rating: RatingSummary }) {
  const R = strings.rating;
  return (
    <div className="space-y-2">
      <h3 className="text-base font-semibold text-chalk">{rating.label}</h3>
      {rating.parts.length > 0 && (
        <ul className="space-y-1">
          {rating.parts.map((p) => (
            <li key={p.id}>
              <PercentileBar
                label={p.label}
                percentile={p.score}
                // Not a percentile: a screen reader hears the score out of 100.
                rank
                display={p.score === null ? undefined : R.partScore(p.score)}
              />
            </li>
          ))}
        </ul>
      )}
      <p className="flex items-baseline gap-2">
        <span className="type-display num text-3xl leading-none text-chalk md:text-5xl">
          {Math.round(rating.score)}
        </span>
        <span className="text-sm text-chalk-2">{R.outOf}</span>
      </p>
      <p className="text-base text-chalk">{R.standing(rating.rank, rating.pool)}</p>
    </div>
  );
}

/** One group's stats, heaviest first within each part. */
function Stats({
  rating,
  stats,
  demo,
}: {
  rating: RatingSummary;
  stats: readonly Stat[];
  /** The demo points at the player's own stats. */
  demo?: string;
}) {
  const R = strings.rating;
  const own = stats.filter((s) => s.group === rating.group);
  const parts = rating.parts.length > 0 ? rating.parts : [{ id: null, label: null }];
  return (
    <div data-demo={demo} className="space-y-2">
      <p className="text-sm text-chalk-2">{R.stats(rating.pool)}</p>
      {parts.map((part) => (
        <div key={part.id ?? 'all'} className="space-y-1">
          {part.label && <h4 className="text-sm font-semibold text-chalk">{part.label}</h4>}
          <ul className="space-y-2" aria-label={part.label ?? rating.label}>
            {own
              .filter((s) => part.id === null || s.part === part.id)
              .sort((a, b) => b.weight - a.weight)
              .map((s) => {
                const term = termForLabel(s.label);
                return (
                  <li key={s.id}>
                    <MetricBar
                      label={s.fewerIsBetter ? R.fewerIsBetter(s.label) : s.label}
                      {...(term ? { term } : {})}
                      percentile={s.percentile}
                      display={R.weight(s.weight)}
                    />
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function RatingVisual({ card }: { card: Card }) {
  const ratings = readRatings(card);
  const stats = readStats(card);
  const [own, ...others] = ratings;
  if (!own) return null;
  return (
    <div className="space-y-4" data-testid="rating">
      <div className={cn('grid gap-4', others.length > 0 && 'sm:grid-cols-2')}>
        {ratings.map((r) => (
          <Summary key={r.group} rating={r} />
        ))}
      </div>
      <Stats rating={own} stats={stats} demo="rating-stats" />
      {others.map((r) => (
        <details key={r.group} className="space-y-2">
          <summary className="min-h-11 cursor-pointer py-2 text-sm text-marker">
            {strings.rating.otherStats(r.label)}
          </summary>
          <Stats rating={r} stats={stats} />
        </details>
      ))}
    </div>
  );
}
