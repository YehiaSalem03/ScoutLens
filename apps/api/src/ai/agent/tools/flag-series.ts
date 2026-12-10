import { TUNABLES } from '@scoutlens/shared';
import { z } from 'zod';
import { flagSeries } from '../../../analytics/anomalies/anomalies';
import { CardBuilder } from '../../../cards/card';
import { defineTool } from './types';
import { loadTeamMatches, type TeamMatch } from './team-matches';

const SERIES = {
  xpts: {
    label: 'expected points per match',
    pick: (m: TeamMatch) => m.xpts,
    floor: TUNABLES.teamView.matchXptsStepMinAbs.value,
  },
  xg_for: {
    label: 'expected goals for per match',
    pick: (m: TeamMatch) => m.xg_for,
    floor: TUNABLES.ai.flagSeriesXgStepMinAbs.value,
  },
  xg_against: {
    label: 'expected goals against per match',
    pick: (m: TeamMatch) => m.xg_against,
    floor: TUNABLES.ai.flagSeriesXgStepMinAbs.value,
  },
  goals_for: { label: 'goals scored per match', pick: (m: TeamMatch) => m.gf, floor: undefined },
  goals_against: {
    label: 'goals conceded per match',
    pick: (m: TeamMatch) => m.ga,
    floor: undefined,
  },
  points: { label: 'points won per match', pick: (m: TeamMatch) => m.pts, floor: undefined },
} as const;

const schema = z.object({
  team_id: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Team id, when known from an earlier result.'),
  team_name: z.string().max(80).optional().describe('Team name when the id is not known.'),
  comp: z
    .string()
    .max(40)
    .optional()
    .describe("Competition-season id; defaults to the league's fullest season."),
  series: z
    .enum(Object.keys(SERIES) as [keyof typeof SERIES, ...Array<keyof typeof SERIES>])
    .describe('Which per-match series to scan for unusual steps.'),
});

export const flagSeriesTool = defineTool({
  name: 'flag_series',
  description:
    "Scan a team's match-by-match series (xpts, xg_for, xg_against, goals_for, goals_against, points) and return the matches where it stepped up or down far more than its own typical movement, biggest first. Use this to find WHERE a season changed, then query_matches to look at those matches.",
  schema,
  async run(args, deps) {
    const team = await loadTeamMatches(deps, args);
    const spec = SERIES[args.series];
    const matches = team.matches;
    const byNumber = new Map(matches.map((m) => [`#${m.number}`, m]));
    const flags = flagSeries(
      matches.map((m) => `#${m.number}`),
      matches.map((m) => spec.pick(m)),
      { seriesName: spec.label, ...(spec.floor !== undefined ? { minAbs: spec.floor } : {}) },
    ).slice(0, TUNABLES.ai.flagSeriesMaxFlags.value);

    const scanned = new CardBuilder({
      id: 'flag_scan',
      title: `${team.name}: ${spec.label}`,
      type: 'kpi',
      subtitle: `${team.competition_name ?? team.comp_season}${team.season_name ? ` ${team.season_name}` : ''}`,
      kpis: [
        { id: 'matches_scanned', label: 'Matches scanned', value: matches.length },
        { id: 'steps_flagged', label: 'Unusual steps found', value: flags.length },
      ],
    });
    const rows = flags.map((f) => {
      const m = byNumber.get(f.label);
      return {
        label: `Match ${f.label.slice(1)}${m?.opponent ? ` ${m.home ? 'against' : 'at'} ${m.opponent}` : ''}`,
        match_number: m?.number ?? 0,
        match_id: m?.match_id ?? '',
        value: f.value,
        previous: f.previous,
        delta: f.delta,
      };
    });
    const flagged = new CardBuilder({
      id: 'flagged_steps',
      title: `Unusual steps in ${spec.label}`,
      type: 'table',
      subtitle: 'Each step is the change from the match before it',
      rows,
      emptyReason:
        rows.length === 0
          ? `No step in ${spec.label} stands out against the team's own typical movement.`
          : null,
      meta: { series: args.series, scanned: matches.length, flagged: flags.length },
    });
    const worst = flags[0];
    return {
      title: `Scanned ${spec.label} for ${team.name} (${flags.length} flagged)`,
      summary:
        flags.length === 0
          ? `${team.name}: no unusual step in ${spec.label} across ${matches.length} matches.`
          : `${team.name}: ${flags.length} unusual step${flags.length === 1 ? '' : 's'} in ${spec.label} across ${matches.length} matches; the largest is at match ${worst?.label.slice(1)} (${worst && worst.delta > 0 ? 'up' : 'down'} ${Math.abs(worst?.delta ?? 0).toFixed(2)}).`,
      entities: [{ kind: 'team', id: team.team_id, name: team.name }],
      cards: [scanned.toCard(), flagged.toCard()],
      caveats: team.caveats,
    };
  },
});
