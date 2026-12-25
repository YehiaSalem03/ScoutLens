/** Invented results in the scorer's format: one outfield pick per rule, one keeper and one named player. */
import type { CaseStudyFile } from './load.ts';

const pick = (rule: string, id: number, hit: boolean): CaseStudyFile['picks'][number] => ({
  rule,
  position_group: 'ST',
  rank: 1,
  player_id: id,
  player_name: `Invented ${id}`,
  team_id: 10,
  score: 81.25,
  minutes_before: 900,
  minutes_after: 700,
  barely_played: false,
  counted: true,
  vaep90: 0.31,
  percentile: hit ? 90 : 40,
  hit,
  vaep_no_shots90: 0.1,
  percentile_no_shots: 40,
  hit_no_shots: false,
  gk_goals_prevented90: null,
});

const rate = (view: string, rule: string, hits: number): CaseStudyFile['rates'][number] => ({
  check: 'main',
  view,
  rule,
  picks: 1,
  hits,
  rate: hits,
  lo: 0,
  hi: 1,
  random_p: rule === 'random' ? null : 0.5,
  minus_goals_assists: null,
  minus_goals_assists_lo: null,
  minus_goals_assists_hi: null,
  minus_most_minutes: null,
  minus_most_minutes_lo: null,
  minus_most_minutes_hi: null,
});

/** The same results with what was added later: the view with danger stopped and the combined shortlist. */
export function withAdditions(plain: CaseStudyFile = inventedResults()): CaseStudyFile {
  const danger = (p: CaseStudyFile['picks'][number]) => ({
    vaep_danger90: p.counted ? 0.4 : null,
    percentile_danger: p.counted ? 80 : null,
    hit_danger: p.counted ? true : null,
  });
  const combined = { ...pick('combined', 1, true), score: null };
  const picks: CaseStudyFile['picks'] = [...plain.picks, combined].map((p) =>
    Object.assign({}, p, danger(p)),
  );
  const hits = (view: string, rule: string) => {
    const key = view === 'vaep' ? 'hit' : view === 'vaep_no_shots' ? 'hit_no_shots' : 'hit_danger';
    return picks.filter((p) => p.rule === rule && p.counted && p[key]).length;
  };
  const rates = ['vaep', 'vaep_no_shots', 'vaep_danger_stopped'].flatMap((view) =>
    ['scoutlens', 'goals_assists', 'most_minutes', 'first_half_vaep', 'combined', 'random'].map(
      (rule) => rate(view, rule, rule === 'random' ? 0.33 : hits(view, rule)),
    ),
  );
  return { ...plain, picks, rates };
}

export function inventedResults(): CaseStudyFile {
  const rules = ['scoutlens', 'goals_assists', 'most_minutes', 'first_half_vaep'];
  return {
    case_study_id: 'case-0a1b2c3d',
    freeze_date: '2016-01-01',
    comp_season: '2_27',
    picks_per_group: 5,
    min_minutes_before: 450,
    min_minutes_after: 450,
    hit_percentile: 67,
    groups: [{ position_group: 'ST', eligible: 3, peers: 3, hits_among_peers: 1 }],
    verdict: { passes: false, headline: 'no', found: [1], missed: [], ahead_not_proven: [] },
    whole_ranking: { n: 3, r: 0.1, lo: -0.2, hi: 0.4 },
    rates: [
      ...['vaep', 'vaep_no_shots'].flatMap((view) => [
        ...rules.map((rule) => rate(view, rule, view === 'vaep' && rule === 'scoutlens' ? 1 : 0)),
        rate(view, 'random', 0.33),
      ]),
    ],
    picks: [
      pick('scoutlens', 1, true),
      ...rules.slice(1).map((rule) => pick(rule, 2, false)),
      {
        ...pick('scoutlens', 3, false),
        position_group: 'GK',
        counted: false,
        hit: null,
        hit_no_shots: null,
        vaep90: null,
        percentile: null,
        vaep_no_shots90: null,
        percentile_no_shots: null,
        gk_goals_prevented90: 0.2,
      },
    ],
    players: [
      {
        key: 'vardy',
        player_id: 1,
        player_name: "Invented O'Name",
        position_group: 'ST',
        team_id: 10,
        minutes_before: 900,
        rank: 1,
        pool_size: 3,
        score: 81.25,
        found: true,
        in_top_3: true,
        label: 'found_held_up',
        similar_method: 'weighted_cosine',
        key_metrics: [{ metric_id: 'np_goals', value: 0.6, percentile: 90 }],
        also_picked_by: [],
        similar: [
          {
            player_id: 2,
            player_name: 'Invented 2',
            team_id: 10,
            minutes: 800,
            score: 0.5,
            shared_strengths: [],
            biggest_difference: null,
          } as { player_name: string },
        ],
        after: { minutes: 700, hit: true },
      },
    ],
    scored_against: {},
  };
}
