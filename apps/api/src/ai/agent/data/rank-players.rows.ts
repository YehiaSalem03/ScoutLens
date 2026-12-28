/** One row of the `rank_players` list, as figures. */
import { RATING_PLURALS } from '../../../players/rating-card';
import { ageFigure, Entities, figure, sampleNote, shownName } from './figures';
import type { Likeness, Ratings } from './rank-players.pool';
import type { RankOrder } from './rank-players.query';
import type { Stats } from './rank-players.ranking';
import { ratingFigure, ratingRank } from './ratings';
import type { PlayerRow } from './resolve';

/** What a player's place in the list is a place in. */
export interface Listing {
  order: RankOrder;
  /** The ranked metrics in words. */
  names: string;
  /** The list is cut down by filters, so a place in it is not a league rank. */
  narrowed: boolean;
  length: number;
}

/** The figure of each asked metric, with season totals apart. */
function statFigures(
  p: PlayerRow,
  name: string,
  { readers, metrics }: Stats,
  { group, inPool }: Ratings,
  order: RankOrder,
  sample: string | undefined,
) {
  const figures: Record<string, unknown> = {};
  const totals: Record<string, unknown> = {};
  for (const r of readers) {
    const m = metrics(p.player_id, r.id);
    if (!r.def) {
      const unit = r.id === 'goals' ? 'goals' : 'goals against xG';
      totals[r.id] = figure(r.value(p.player_id), `${name} ${r.label}`, unit, { sample });
      continue;
    }
    const key = `${p.player_id}|${r.id}`;
    const narrow = inPool.has(key);
    figures[r.id] = figure(
      r.rate ? r.value(p.player_id) : m?.per90,
      `${name} ${r.label}${r.rate ? '' : ' per 90'}`,
      r.def.unit,
      {
        percentile: narrow ? inPool.get(key) : m?.percentile,
        pool: narrow ? RATING_PLURALS[group!] : undefined,
        sample,
        lower: r.def.polarity === 'lower_better',
      },
    );
    if (order === 'season_total' && !r.rate)
      totals[r.id] = figure(m?.total, `${name} ${r.label} in the season`, 'season total');
  }
  return { figures, totals };
}

/** The player's place, and in rating order the rating that earned it. */
function standingOf(
  p: PlayerRow,
  index: number,
  name: string,
  { group, byPlayer }: Ratings,
  { order, names, narrowed, length }: Listing,
) {
  const rating = byPlayer.get(p.player_id);
  const ranked = rating && { ...rating, rating_group: group! };
  if (order !== 'position_rating') {
    const place = figure(
      index + 1,
      `${name} place on ${names}, ${narrowed ? 'place' : 'rank'} of ${length}`,
      narrowed ? 'place' : 'rank',
    );
    return { place, rating, rated: undefined };
  }
  const rated = ranked && {
    rating: ratingFigure(name, group!, ranked.score),
    ...(ranked.is_primary
      ? { rank: ratingRank(name, ranked, true) }
      : { would_rank: ratingRank(name, ranked, false) }),
  };
  // In rating order the only rank is the rating's own, and a player of the other group has none.
  const place = ranked?.is_primary ? ratingRank(name, ranked, true) : null;
  return { place, rating, rated };
}

export function playerListRow(
  p: PlayerRow,
  index: number,
  entities: Entities,
  stats: Stats,
  ratings: Ratings,
  likeness: Likeness | undefined,
  listing: Listing,
) {
  const name = entities.player(p.player_id, shownName(p));
  const sample = sampleNote(p.minutes);
  const { figures, totals } = statFigures(p, name, stats, ratings, listing.order, sample);
  const { place, rating, rated } = standingOf(p, index, name, ratings, listing);
  return {
    ...(place ? { rank: place } : {}),
    name,
    team: entities.team(p.team_id, p.team),
    position: p.position_group,
    role: p.role,
    age: ageFigure(p.age, name),
    minutes: figure(p.minutes, `${name} minutes`, 'minutes'),
    ...(sample ? { sample } : {}),
    ...(rating?.between_roles ? { between_roles: true } : {}),
    ...(rated ? { position_rating: rated } : {}),
    ...(likeness
      ? {
          similarity: figure(
            likeness.scores.get(p.player_id),
            `${name} similarity to ${shownName(likeness.target)}`,
          ),
        }
      : {}),
    ...(Object.keys(figures).length > 0 ? { metrics: figures } : {}),
    ...(Object.keys(totals).length > 0 ? { season_totals: totals } : {}),
  };
}
