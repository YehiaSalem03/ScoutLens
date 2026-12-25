/**
 * An invented case study for unit tests and for the e2e fixture database: three picks a position,
 * a shortlist that passes, one named player found and two not. Nothing here is a real result.
 * `additions: false` gives results scored before the view and the list that were added later.
 *
 * Design position: deliberately unlike the real one (other pick count, other verdict), so code that
 * assumes either fails. Node also runs this file as it is, to seed the database, so it imports
 * types only.
 */
import type {
  CaseStudy,
  CaseStudyPick,
  CaseStudyPlayer,
  CaseStudyRate,
  CaseStudyResult,
} from '@/lib/api';

export interface RosterPlayer {
  player_id: number;
  player_name: string;
  team_id: number;
  team_name: string | null;
}

export interface CaseStudyOptions {
  /** Who plays the parts, at least `ROSTER_SIZE` of them; the seed passes the fixture's players. */
  roster?: readonly RosterPlayer[];
  compSeason?: string;
  freezeDate?: string;
  additions?: boolean;
}

type Rule = Exclude<CaseStudyRate['rule'], 'random'>;
type Group = CaseStudyPick['position_group'];
type Key = CaseStudyPlayer['key'];

const OUTFIELD = ['CB', 'FB', 'DM_CM', 'AM_W', 'ST'] as const;
type Outfield = (typeof OUTFIELD)[number];

/** Second-half percentiles of each position's four candidates; null barely played. */
const AFTER: Record<Outfield, (number | null)[]> = {
  CB: [88, 75, 70, 40],
  FB: [92, 68, 70, 20],
  DM_CM: [80, 75, null, 50],
  AM_W: [90, 67, 10, 55],
  ST: [72, 5, 60, 95],
};
/** Which candidates each method picks, in its order. */
const LISTS: Record<Rule, number[]> = {
  scoutlens: [0, 1, 2],
  goals_assists: [0, 1, 3],
  most_minutes: [0, 2, 3],
  first_half_vaep: [1, 2, 3],
  // A name from both lists, one from each alone.
  combined: [0, 2, 3],
};
const ELIGIBLE: Record<Group, number> = { GK: 3, CB: 9, FB: 8, DM_CM: 12, AM_W: 10, ST: 7 };
const PICKS = 3;
const HIT = 67;
/** Five positions of four, one more named player, three goalkeepers. */
export const ROSTER_SIZE = 24;
const EXTRA = 20;

const SURNAMES =
  'Alder Birch Cedar Damson Elm Fir Gorse Hazel Ivy Juniper Kauri Larch Maple Nutmeg Olive Pine Quince Rowan Sorrel Teak Upas Viburnum Willow Yew'.split(
    ' ',
  );

const INVENTED: RosterPlayer[] = SURNAMES.map((surname, i) => ({
  player_id: 990_001 + i,
  player_name: `Sam ${surname}`,
  team_id: 99_001 + (i % 2),
  team_name: `Invented ${i % 2 ? 'Rovers' : 'United'}`,
}));

const barely = (p: number | null): boolean => p === null;
const isHit = (p: number | null): boolean => p !== null && p >= HIT;
const noShots = (p: number | null): number | null => (p === null ? null : Math.max(0, p - 15));
/** With danger stopped, the low ones rise and the rest slip a little. */
const stopped = (p: number): number => (p < 50 ? p + 40 : p - 10);

function makePick(
  who: RosterPlayer,
  rule: Rule,
  group: Group,
  rank: number,
  percentile: number | null,
): CaseStudyPick {
  const counted = group !== 'GK';
  const other = noShots(percentile);
  return {
    ...who,
    rule,
    position_group: group,
    rank,
    score: rule === 'combined' ? null : 90 - rank * 5,
    minutes_before: 1500 - rank * 50,
    minutes_after: barely(percentile) && counted ? 120 : 1200,
    barely_played: counted && barely(percentile),
    counted,
    vaep90: counted && percentile !== null ? percentile / 200 : null,
    percentile: counted ? percentile : null,
    hit: counted ? isHit(percentile) : null,
    vaep_no_shots90: counted && other !== null ? other / 400 : null,
    percentile_no_shots: counted ? other : null,
    hit_no_shots: counted ? isHit(other) : null,
    vaep_danger90: counted && percentile !== null ? stopped(percentile) / 200 : null,
    percentile_danger: counted && percentile !== null ? stopped(percentile) : null,
    hit_danger: counted ? percentile !== null && isHit(stopped(percentile)) : null,
    gk_goals_prevented90: counted ? null : 0.1,
  };
}

const HIT_COLUMNS = {
  vaep: 'hit',
  vaep_no_shots: 'hit_no_shots',
  vaep_danger_stopped: 'hit_danger',
} as const;

function makeRates(picks: CaseStudyPick[], additions: boolean): CaseStudyRate[] {
  const checks = [
    'main',
    'eligible_900',
    'top_3',
    'hit_line_75',
    'hit_line_50',
    'without_barely_played',
  ] as const;
  const rules = [
    'scoutlens',
    'goals_assists',
    'most_minutes',
    'random',
    'first_half_vaep',
    ...(additions ? (['combined'] as const) : []),
  ] as const;
  const views = [
    'vaep',
    'vaep_no_shots',
    ...(additions ? (['vaep_danger_stopped'] as const) : []),
  ] as const;
  return checks.flatMap((check) =>
    views.flatMap((view) =>
      rules.map((rule): CaseStudyRate => {
        const scored = (r: string) =>
          picks.filter(
            (p) =>
              p.rule === r && p.counted && !(check === 'without_barely_played' && p.barely_played),
          );
        const hitsOf = (r: string) => scored(r).filter((p) => p[HIT_COLUMNS[view]]).length;
        const mine = scored(rule === 'random' ? 'scoutlens' : rule).length;
        const hits = rule === 'random' ? mine / 3 : hitsOf(rule);
        const rate = mine ? hits / mine : null;
        const ours = rule === 'scoutlens';
        const gap = (r: string) => (ours && mine ? (hits - hitsOf(r)) / mine : null);
        const around = (v: number | null, by: number) => (v === null ? null : v + by);
        return {
          check,
          view,
          rule,
          picks: mine,
          hits,
          rate,
          lo: rate === null ? null : Math.max(0, rate - 0.2),
          hi: rate === null ? null : Math.min(1, rate + 0.2),
          random_p: rule === 'random' ? null : 0.02,
          minus_goals_assists: gap('goals_assists'),
          minus_goals_assists_lo: around(gap('goals_assists'), -0.2),
          minus_goals_assists_hi: around(gap('goals_assists'), 0.2),
          minus_most_minutes: gap('most_minutes'),
          minus_most_minutes_lo: around(gap('most_minutes'), -0.1),
          minus_most_minutes_hi: around(gap('most_minutes'), 0.3),
        };
      }),
    ),
  );
}

const METRICS = [
  { metric_id: 'np_goals', label: 'Non-penalty goals' },
  { metric_id: 'xa', label: 'Expected assists' },
  { metric_id: 'progressive_passes', label: 'Progressive passes' },
];

export function makeCaseStudy({
  roster = INVENTED,
  compSeason = '9001_1',
  freezeDate = '2001-01-01',
  additions = true,
}: CaseStudyOptions = {}): CaseStudy {
  if (roster.length < ROSTER_SIZE)
    throw new Error(`the invented case study needs ${ROSTER_SIZE} players, got ${roster.length}`);
  const cast = roster.map(({ player_id, player_name, team_id, team_name }) => ({
    player_id,
    player_name,
    team_id,
    team_name,
  }));
  const candidate = (group: number, i: number) => cast[group * 4 + i]!;

  const listed = (Object.keys(LISTS) as Rule[]).filter((r) => additions || r !== 'combined');
  const made = listed.flatMap((rule) => [
    ...(rule === 'scoutlens'
      ? [0, 1, 2].map((i) => makePick(cast[EXTRA + 1 + i]!, rule, 'GK', i + 1, null))
      : []),
    ...OUTFIELD.flatMap((group, g) =>
      LISTS[rule].map((i, at) => makePick(candidate(g, i), rule, group, at + 1, AFTER[group][i]!)),
    ),
  ]);
  const picks = additions
    ? made
    : made.map((p) => ({ ...p, vaep_danger90: null, percentile_danger: null, hit_danger: null }));

  const player = (
    key: Key,
    who: RosterPlayer,
    group: Outfield,
    rank: number,
    percentile: number,
    alsoPickedBy: Rule[],
  ): CaseStudyPlayer => {
    const found = rank <= PICKS;
    const hit = isHit(percentile);
    return {
      ...who,
      key,
      position_group: group,
      minutes_before: 1400,
      rank,
      pool_size: ELIGIBLE[group],
      score: 90 - rank * 5,
      key_metrics: METRICS.map((m, i) => ({ ...m, value: 0.2 + i / 10, percentile: 90 - i * 30 })),
      found,
      in_top_3: rank <= 3,
      also_picked_by: alsoPickedBy,
      similar_method: 'noise_whitened_cosine',
      similar: cast
        .filter((p) => p.player_id !== who.player_id)
        .slice(0, 5)
        .map((p, i) => ({
          ...p,
          minutes: 1300,
          score: 0.9 - i / 20,
          shared_strengths: [{ ...METRICS[0]!, z_target: 1.5, z_other: 1.2 }],
          biggest_difference: { ...METRICS[1]!, z_target: 1, z_other: -0.5, higher: 'target' },
        })),
      after: {
        minutes: 1200,
        vaep90: percentile / 200,
        percentile,
        hit,
        vaep_danger90: additions ? stopped(percentile) / 200 : null,
        percentile_danger: additions ? stopped(percentile) : null,
        hit_danger: additions ? isHit(stopped(percentile)) : null,
        barely_played: false,
        goals: 4,
        assists: 2,
        key_metrics: METRICS.map((m, i) => ({ ...m, value: 0.25 + i / 10 })),
      },
      label: found
        ? hit
          ? 'found_held_up'
          : 'found_not_held_up'
        : hit
          ? 'missed'
          : 'not_found_not_contradicted',
    };
  };
  // Listed as the API lists them: by key.
  const players = [
    player('kante', cast[EXTRA]!, 'DM_CM', 5, 35, []),
    player('mahrez', candidate(3, 0), 'AM_W', 1, 90, ['goals_assists', 'most_minutes']),
    player('vardy', candidate(4, 3), 'ST', 4, 95, [
      'goals_assists',
      'most_minutes',
      'first_half_vaep',
    ]),
  ];

  const correlation = { n: 45, r: 0.24, lo: 0.05, hi: 0.41 };
  return {
    case_study_id: 'case-invented',
    freeze_date: freezeDate,
    comp_season: compSeason,
    picks_per_group: PICKS,
    min_minutes_before: 450,
    min_minutes_after: 450,
    hit_percentile: HIT,
    matches: { before: 90, after: 110, first_date: '2000-08-12', last_date: '2001-05-20' },
    groups: (['GK', ...OUTFIELD] as const).map((group) => ({
      position_group: group,
      eligible: ELIGIBLE[group],
      peers: ELIGIBLE[group] - 1,
      hits_among_peers: group === 'GK' ? null : Math.floor((ELIGIBLE[group] - 1) / 3),
    })),
    verdict: {
      passes: true,
      beats_random: true,
      beats_goals_assists: true,
      beats_most_minutes: true,
      random_p: 0.02,
      hits_needed: 9,
      found: [players[1]!.player_id],
      missed: [players[0]!.player_id, players[2]!.player_id],
      headline: 'partly',
      ahead_not_proven: ['goals_assists'],
    },
    whole_ranking: { ...correlation, no_shots: { ...correlation, r: 0.18 } },
    rates: makeRates(picks, additions),
    picks,
    players,
    scored_against: {
      pipeline_version: 'invented',
      source_manifest_sha: 'invented',
      vaep_id: 'invented',
      frozen_commit: 'invented',
      frozen_data_version: 'invented',
    },
  };
}

export function makeCaseStudyResult(study: CaseStudy = makeCaseStudy()): CaseStudyResult {
  return { available: true, reason: null, study };
}

/** What a database without results answers. */
export function noCaseStudy(): CaseStudyResult {
  return { available: false, reason: 'This database holds no case study results.', study: null };
}
