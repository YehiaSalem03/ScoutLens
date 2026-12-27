/**
 * What the case study page says, worked out from the API's answer: who is shown in what order, and
 * the few figures the results do not hold (standing at the freeze, overlap between lists, the gap
 * to the last pick, the biggest fall).
 *
 * Design position: pure functions over one study, shared by the page, the Home band and the preview
 * image so they cannot disagree. No result is assumed: any verdict, any number of picks, any
 * number of players found, and lists or values that are missing. Ties are settled by rank and
 * then player id, so the same data always reads the same way.
 */
import { POSITION_GROUPS, shortName, type PositionGroupId } from '@scoutlens/shared';
import type { CaseStudy, CaseStudyPick, CaseStudyPlayer, CaseStudyRate } from '@/lib/api';

/** The methods that name players; random does not. The combined list was added later. */
export const LIST_RULES = [
  'scoutlens',
  'goals_assists',
  'most_minutes',
  'first_half_vaep',
  'combined',
] as const;
export type ListRule = (typeof LIST_RULES)[number];
/** The pick board's anchor; a link to it also switches the board to the combined list. */
export const COMBINED_ANCHOR = 'case-combined-list';
export type Headline = CaseStudy['verdict']['headline'];
export type PlayerLabel = CaseStudyPlayer['label'];

/** A place among `pool` as 0-100, best highest: the app's percentile formula applied to a rank. */
export function standing(rank: number | null, pool: number): number | null {
  if (rank === null || pool < 1) return null;
  return ((pool - rank + 0.5) / pool) * 100;
}

/** The standing that divides the last pick from the first player left out. */
export function cutStanding(pool: number, picksPerGroup: number): number | null {
  return pool < 1 ? null : (Math.max(0, pool - picksPerGroup) / pool) * 100;
}

/** The deciding figures of one method: the main check, on VAEP unless the other view is asked for. */
export function mainRate(
  study: CaseStudy,
  rule: CaseStudyRate['rule'],
  view: CaseStudyRate['view'] = 'vaep',
): CaseStudyRate | null {
  return study.rates.find((r) => r.check === 'main' && r.view === view && r.rule === rule) ?? null;
}

/** The hit rate a shortlist needed to be clear of luck, on the scale of the main rates. */
export function passMark(study: CaseStudy): number | null {
  const picks = mainRate(study, 'scoutlens')?.picks ?? 0;
  return picks > 0 ? Math.min(1, study.verdict.hits_needed / picks) : null;
}

/** Found first, then not proven wrong, then the misses: the story ends on the tool's failure. */
const LANDING: readonly PlayerLabel[] = [
  'found_held_up',
  'not_found_not_contradicted',
  'found_not_held_up',
  'missed',
];

export function landingOrder(players: readonly CaseStudyPlayer[]): CaseStudyPlayer[] {
  return [...players].sort(
    (a, b) =>
      LANDING.indexOf(a.label) - LANDING.indexOf(b.label) ||
      (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
      a.player_id - b.player_id,
  );
}

export type FailReason =
  | 'goals_assists_level'
  | 'goals_assists_better'
  | 'most_minutes_level'
  | 'most_minutes_better'
  | 'random';

export interface ShortAnswer {
  headline: Headline;
  /** Why the shortlist failed; null when it passed. */
  reason: FailReason | null;
  /** Short names of the named players ScoutLens had, and of those it did not. */
  found: string[];
  missed: string[];
}

function failReason(study: CaseStudy): FailReason {
  const ours = mainRate(study, 'scoutlens')?.hits ?? 0;
  for (const rule of ['goals_assists', 'most_minutes'] as const) {
    if (study.verdict[`beats_${rule}`]) continue;
    return `${rule}_${(mainRate(study, rule)?.hits ?? 0) > ours ? 'better' : 'level'}`;
  }
  return 'random';
}

export function shortAnswer(study: CaseStudy): ShortAnswer {
  const names = (ids: readonly number[]) =>
    // In landing order reversed, so the player the tool failed on is named first.
    landingOrder(study.players)
      .reverse()
      .filter((p) => ids.includes(p.player_id))
      .map((p) => shortName({ name: p.player_name }));
  return {
    headline: study.verdict.headline,
    reason: study.verdict.passes ? null : failReason(study),
    found: names(study.verdict.found),
    missed: names(study.verdict.missed),
  };
}

/** For the closing sentence: how many of the named players were hits, and how many of those were picked. */
export function closingTally(players: readonly CaseStudyPlayer[]) {
  const above = players.filter((p) => p.after.hit);
  return {
    total: players.length,
    above: above.length,
    picked: above.filter((p) => p.found).length,
  };
}

const byPosition = (a: CaseStudyPick, b: CaseStudyPick): number =>
  POSITION_GROUPS.indexOf(a.position_group) - POSITION_GROUPS.indexOf(b.position_group) ||
  a.rank - b.rank ||
  a.player_id - b.player_id;

/** Every pick of one method, goalkeepers included. */
export function picksOf(study: CaseStudy, rule: ListRule): CaseStudyPick[] {
  return study.picks.filter((p) => p.rule === rule).sort(byPosition);
}

const countedOf = (study: CaseStudy, rule: ListRule) =>
  picksOf(study, rule).filter((p) => p.counted);

/** Listed but never scored (goalkeepers). */
export const notScored = (study: CaseStudy, rule: ListRule): CaseStudyPick[] =>
  picksOf(study, rule).filter((p) => !p.counted);

const placed = (p: CaseStudyPick): boolean => !p.barely_played && p.percentile !== null;

/** Scored picks with no height on the board: they barely played after the freeze. */
export const benchOf = (study: CaseStudy, rule: ListRule): CaseStudyPick[] =>
  countedOf(study, rule).filter((p) => !placed(p));

/** One player of the pick board, on however many lists. */
export interface BoardEntry {
  player_id: number;
  player_name: string;
  team_name: string | null;
  position_group: PositionGroupId;
  percentile: number;
  hit: boolean;
  /** Place on each list that has this player. */
  ranks: Partial<Record<ListRule, number>>;
}

/**
 * Everyone any list put on the board, once each. The board is laid out from all of them, so a
 * player on two lists stays in the same spot when the list is switched.
 */
export function boardEntries(study: CaseStudy): BoardEntry[] {
  const entries = new Map<number, BoardEntry>();
  for (const rule of LIST_RULES) {
    for (const p of countedOf(study, rule)) {
      if (!placed(p)) continue;
      const entry = entries.get(p.player_id) ?? {
        player_id: p.player_id,
        player_name: p.player_name,
        team_name: p.team_name,
        position_group: p.position_group,
        percentile: p.percentile!,
        hit: p.hit === true,
        ranks: {},
      };
      entry.ranks[rule] = p.rank;
      entries.set(p.player_id, entry);
    }
  }
  return [...entries.values()];
}

/** The outfield positions the study scored, in the app's order. */
export function scoredGroups(study: CaseStudy): PositionGroupId[] {
  return POSITION_GROUPS.filter((g) =>
    study.picks.some((p) => p.counted && p.position_group === g),
  );
}

/** How many scored picks two lists share, out of the first list's. */
export function listOverlap(study: CaseStudy, a: ListRule, b: ListRule) {
  const other = new Set(countedOf(study, b).map((p) => p.player_id));
  const mine = countedOf(study, a);
  return { shared: mine.filter((p) => other.has(p.player_id)).length, of: mine.length };
}

/** Every scored pick of a method that was not a hit, those who barely played included. */
export const misses = (study: CaseStudy, rule: ListRule = 'scoutlens'): CaseStudyPick[] =>
  countedOf(study, rule).filter((p) => p.hit !== true);

/** Hits one method had and the other did not. */
export function hitsOnlyBy(
  study: CaseStudy,
  rule: ListRule = 'goals_assists',
  other: ListRule = 'scoutlens',
): CaseStudyPick[] {
  const theirs = new Set(countedOf(study, other).map((p) => p.player_id));
  return countedOf(study, rule).filter((p) => p.hit === true && !theirs.has(p.player_id));
}

/** ScoutLens beside goals plus assists: the counts the two lead sentences are written from. */
export function headToHead(study: CaseStudy) {
  const ours = mainRate(study, 'scoutlens');
  const theirs = mainRate(study, 'goals_assists');
  return {
    picks: countedOf(study, 'scoutlens').length,
    hits: ours?.hits ?? countedOf(study, 'scoutlens').filter((p) => p.hit === true).length,
    theirHits: theirs?.hits ?? null,
    shared: listOverlap(study, 'scoutlens', 'goals_assists').shared,
    missed: misses(study).length,
    theirsOnly: hitsOnlyBy(study).length,
  };
}

/** The view added after the results were known. Results scored before it have no such rates. */
export const DANGER_VIEW = 'vaep_danger_stopped';

/** ScoutLens beside goals plus assists with danger stopped; null without that view. */
export function dangerRecord(study: CaseStudy) {
  const ours = mainRate(study, 'scoutlens', DANGER_VIEW);
  const theirs = mainRate(study, 'goals_assists', DANGER_VIEW);
  if (!ours || !theirs) return null;
  const { minus_goals_assists_lo: lo, minus_goals_assists_hi: hi } = ours;
  return {
    hits: ours.hits,
    theirHits: theirs.hits,
    /** The interval of the gap between them excludes no gap. */
    proven: (lo ?? 0) > 0 || (hi ?? 0) < 0,
  };
}

/** The list or lists that put a name on the combined shortlist. */
export type Source = 'both' | 'scoutlens' | 'goals_assists';

export function sourceOf(study: CaseStudy, playerId: number): Source {
  const on = (rule: ListRule) => countedOf(study, rule).some((p) => p.player_id === playerId);
  if (!on('goals_assists')) return 'scoutlens';
  return on('scoutlens') ? 'both' : 'goals_assists';
}

/** The figures of the combined shortlist's block; null for results without the list. */
export function combinedRecord(study: CaseStudy) {
  const combined = mainRate(study, 'combined');
  const ours = mainRate(study, 'scoutlens');
  const theirs = mainRate(study, 'goals_assists');
  const random = mainRate(study, 'random');
  const noShots = mainRate(study, 'combined', 'vaep_no_shots');
  const theirsNoShots = mainRate(study, 'goals_assists', 'vaep_no_shots');
  if (!combined || !ours || !theirs || !random || !noShots || !theirsNoShots) return null;
  const hitIds = new Set(
    countedOf(study, 'combined')
      .filter((p) => p.hit === true)
      .map((p) => p.player_id),
  );
  return {
    names: combined.picks,
    random: random.hits,
    /** The named players of the study who are on the list and were hits. */
    including: landingOrder(study.players)
      .filter((p) => hitIds.has(p.player_id))
      .map((p) => shortName({ name: p.player_name })),
    hits: combined.hits,
    ours: ours.hits,
    theirs: theirs.hits,
    noShots: noShots.hits,
    theirsNoShots: theirsNoShots.hits,
  };
}

/** Named players who were hits and were not picked. */
export const missedPlayers = (players: readonly CaseStudyPlayer[]): CaseStudyPlayer[] =>
  landingOrder(players).filter((p) => p.label === 'missed');

export interface Fall {
  pick: CaseStudyPick;
  /** Standing at the freeze and percentile after it. */
  from: number;
  to: number;
}

/** The ScoutLens pick that dropped furthest; null when none with a second half went down. */
export function biggestFall(study: CaseStudy): Fall | null {
  const falls = countedOf(study, 'scoutlens')
    .filter(placed)
    .flatMap((pick) => {
      const pool = study.groups.find((g) => g.position_group === pick.position_group)?.eligible;
      const from = standing(pick.rank, pool ?? 0);
      const to = pick.percentile!;
      return from !== null && from > to ? [{ pick, from, to }] : [];
    });
  falls.sort(
    (a, b) =>
      b.from - b.to - (a.from - a.to) ||
      a.pick.rank - b.pick.rank ||
      a.pick.player_id - b.pick.player_id,
  );
  return falls[0] ?? null;
}

export interface PositionRecord {
  position_group: PositionGroupId;
  hits: number;
  picks: number;
}

/** Hits by position, worst first; the first is the worst position. */
export function positionRecords(study: CaseStudy, rule: ListRule = 'scoutlens'): PositionRecord[] {
  const picks = countedOf(study, rule);
  return scoredGroups(study)
    .map((position_group) => {
      const mine = picks.filter((p) => p.position_group === position_group);
      return {
        position_group,
        hits: mine.filter((p) => p.hit === true).length,
        picks: mine.length,
      };
    })
    .filter((r) => r.picks > 0)
    .sort((a, b) => a.hits / a.picks - b.hits / b.picks || b.picks - a.picks);
}

export interface PickGap {
  last: CaseStudyPick;
  score: number;
  lastScore: number;
  /** ScoutLens score points between the last player picked and this one. */
  gap: number;
}

/** How far a player left out was from the last one picked in the same position. */
export function gapToLastPick(study: CaseStudy, player: CaseStudyPlayer): PickGap | null {
  const last = picksOf(study, 'scoutlens')
    .filter((p) => p.position_group === player.position_group)
    .at(-1);
  if (player.found || player.score === null || !last || last.score === null) return null;
  return { last, score: player.score, lastScore: last.score, gap: last.score - player.score };
}

/**
 * The one editorial choice on the page: the finds the headline names, in order, when they are among
 * the finds (Van Dijk, Mané, Payet). Any place left goes to the best-placed finds.
 */
export const FEATURED_IDS: readonly number[] = [3669, 3629, 3491];

/** A second-half percentile turned back into a place among `peers`: 1 is best. */
export const placeInPosition = (percentile: number, peers: number): number =>
  Math.round(peers - (percentile / 100) * peers + 0.5);

export interface Find {
  pick: CaseStudyPick;
  /** Place after the freeze and how many it is among; null without a percentile or peers. */
  place: number | null;
  peers: number;
}

/** ScoutLens's hits that goals plus assists did not list, best place first. */
export function finds(study: CaseStudy): Find[] {
  return hitsOnlyBy(study, 'scoutlens', 'goals_assists')
    .map((pick) => {
      const peers = study.groups.find((g) => g.position_group === pick.position_group)?.peers ?? 0;
      const place =
        pick.percentile === null || peers < 1 ? null : placeInPosition(pick.percentile, peers);
      return { pick, place, peers };
    })
    .sort(
      (a, b) =>
        (a.place ?? Infinity) - (b.place ?? Infinity) ||
        b.peers - a.peers ||
        a.pick.player_id - b.pick.player_id,
    );
}

/** Up to three finds for the headline's sentence; `found` is already in order of place. */
export function featuredFinds(found: readonly Find[]): Find[] {
  const chosen = FEATURED_IDS.flatMap((id) => found.filter((f) => f.pick.player_id === id));
  const rest = found.filter((f) => !FEATURED_IDS.includes(f.pick.player_id));
  return [...chosen, ...rest].slice(0, 3);
}

/** The finds that the most minutes list did not have either. */
export function notOnMostMinutes(study: CaseStudy, found: readonly Find[]): number {
  const listed = new Set(countedOf(study, 'most_minutes').map((p) => p.player_id));
  return found.filter((f) => !listed.has(f.pick.player_id)).length;
}

/** The combined list, only when it did better than both lists it is made of; null otherwise. */
export function together(study: CaseStudy) {
  const record = combinedRecord(study);
  return record && record.hits > record.ours && record.hits > record.theirs ? record : null;
}

export type TallyRule = 'combined' | 'scoutlens' | 'goals_assists' | 'random';

/** Hits of each list out of ScoutLens's picks, the combined list first and only when better. */
export function tally(study: CaseStudy): {
  picks: number;
  rows: { rule: TallyRule; hits: number }[];
} {
  const rules: TallyRule[] = ['scoutlens', 'goals_assists', 'random'];
  if (together(study)) rules.unshift('combined');
  return {
    picks: headToHead(study).picks,
    rows: rules.flatMap((rule) => {
      const rate = mainRate(study, rule);
      return rate ? [{ rule, hits: rate.hits }] : [];
    }),
  };
}

/** The figures of the hero's line on the official result. */
export function officialRecord(study: CaseStudy) {
  const { hits, theirHits, picks } = headToHead(study);
  return {
    headline: study.verdict.headline,
    ours: hits,
    theirs: theirHits,
    picks,
    combined: together(study) !== null,
  };
}
