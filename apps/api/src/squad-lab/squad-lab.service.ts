/**
 * Squad lab reads: the lineup a team's slots are drawn from, and the deterministic what-if.
 *
 * Design position: no model, no LLM. The what-if reads three per-90 metric rows per player and,
 * for the range only, the player's per-match shots; everything else is the formula in
 * `contribution.ts`. A question the data cannot answer (unknown minutes, same player, xG model not
 * applied) is a 200 with `available: false` and a reason, not an error: the panel shows the reason.
 */
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { TUNABLES, formationLabel } from '@scoutlens/shared';
import { DuckDbService, type Db } from '../data/duckdb.service';
import { POSITION_LABELS } from '../teams/context';
import {
  contributionPer90,
  estimate,
  spreadOf,
  type Contribution,
  type ShrunkRate,
  type PlayerRates,
} from './contribution';
import { FORMATION_NAME, FORMATION_SLOTS } from './formation';
import {
  buildXi,
  modalShape,
  mostUsedFormation,
  type FormationMatch,
  type PositionMinutes,
  type StarterRow,
  type Xi,
} from './xi';
import { XG_AGAINST_REASON, type SquadLineup, type WhatIfResult } from './squad-lab.schemas';

interface WhatIfRequest {
  teamId: number;
  comp?: string | undefined;
  slot: string;
  outgoingId: number;
  incomingId: number;
  incomingComp?: string | undefined;
  minutesShare: number;
  finishingRegresses: boolean;
  adjustment: number;
}

interface TeamSeason {
  name: string;
  comp_season: string;
  matches: number;
  xg_for: number | null;
}

interface PlayerSeason {
  player_id: number;
  name: string;
  nickname?: string | null;
  comp_season: string;
  minutes: number;
}

const CAVEAT =
  'An estimate from last-season rates, not a forecast: it ignores tactics, fit, injuries and how a new team changes a player. Expected goals for only; expected goals against is not estimated.';

const MATCHES_NOTE = (n: number): string =>
  `Spread over the ${n} matches the team played in this competition-season.`;

@Injectable()
export class SquadLabService {
  constructor(@Inject(DuckDbService) private readonly duck: DuckDbService) {}

  lineup(teamId: number, comp?: string): Promise<SquadLineup> {
    return this.duck.withConnection((db) => this.buildLineup(db, teamId, comp));
  }

  private async buildLineup(db: Db, teamId: number, comp?: string): Promise<SquadLineup> {
    {
      const team = await this.team(db, teamId, comp);
      const players = await db.all<PlayerSeason & { position_group: string | null }>(
        `SELECT ps.player_id::INTEGER AS player_id, p.name, p.nickname, ps.comp_season, ps.minutes, ps.position_group
         FROM player_season ps JOIN players p ON p.player_id = ps.player_id
         WHERE ps.team_id = ? AND ps.comp_season = ?
         ORDER BY ps.minutes DESC, p.name`,
        [teamId, team.comp_season],
      );
      const available = Math.max(team.matches * 90, 1);
      const slotPlayer = (p: (typeof players)[number] | undefined) =>
        p
          ? {
              player_id: p.player_id,
              name: p.name,
              nickname: p.nickname ?? null,
              minutes: p.minutes,
              minutes_share: Math.min(p.minutes / available, 1),
            }
          : null;

      const xi = await this.formationXi(db, teamId, team.comp_season, players);
      if (xi) {
        const byId = new Map(players.map((p) => [p.player_id, p]));
        const fallbacks = xi.slots.filter((s) => s.fallback).length;
        return {
          team_id: teamId,
          name: team.name,
          comp_season: team.comp_season,
          matches: team.matches,
          formation: formationLabel(xi.formation),
          slots: xi.slots.map((s) => ({
            slot_id: s.slot_id,
            position_group: s.position_group,
            position: s.position,
            label: s.label,
            x: s.x,
            y: s.y,
            player: slotPlayer(s.player_id === null ? undefined : byId.get(s.player_id)),
          })),
          caveats: [
            `${formationLabel(xi.formation)} is ${team.name}'s most-used starting formation (${xi.used} of ${xi.of} matches). Each slot shows the player with the most minutes in that exact position.`,
            ...(fallbacks > 0
              ? [
                  `${fallbacks === 1 ? 'One slot shows' : `${fallbacks} slots show`} the closest player from the same side or role, because nobody has minutes in that exact position.`,
                ]
              : []),
          ],
        };
      }

      return {
        team_id: teamId,
        name: team.name,
        comp_season: team.comp_season,
        matches: team.matches,
        formation: FORMATION_NAME,
        slots: FORMATION_SLOTS.map((s) => ({
          slot_id: s.slot_id,
          position_group: s.position_group,
          position: null,
          label: POSITION_LABELS[s.position_group],
          x: s.x,
          y: s.y,
          player: slotPlayer(players.filter((p) => p.position_group === s.position_group)[s.rank]),
        })),
        caveats: [
          `${FORMATION_NAME} is a display layout, not the team's recorded shape (no formation data for this team): each slot shows the team's n-th player in that position group by minutes.`,
        ],
      };
    }
  }

  /**
   * The team's most-used formation filled with exact positions, or null when the source recorded
   * no formation (or no full eleven) so the caller draws the fixed layout instead.
   */
  private async formationXi(
    db: Db,
    teamId: number,
    compSeason: string,
    players: { player_id: number }[],
  ): Promise<Xi | null> {
    const formations = await db.all<FormationMatch>(
      `SELECT f.match_id::INTEGER AS match_id, f.formation
       FROM team_match_formation f JOIN matches m ON m.match_id = f.match_id
       WHERE f.team_id = ? AND m.comp_season = ?`,
      [teamId, compSeason],
    );
    const top = mostUsedFormation(formations);
    if (!top) return null;
    const used = new Set(
      formations.filter((f) => f.formation === top.formation).map((f) => f.match_id),
    );
    const starters = await db.all<StarterRow>(
      `SELECT pm.match_id::INTEGER AS match_id, pm.start_position
       FROM player_match pm JOIN matches m ON m.match_id = pm.match_id
       WHERE pm.team_id = ? AND m.comp_season = ? AND pm.started AND pm.start_position IS NOT NULL`,
      [teamId, compSeason],
    );
    const shape = modalShape(starters, used);
    if (!shape) return null;
    const spells = await db.all<PositionMinutes>(
      `SELECT s.player_id::INTEGER AS player_id, s.position, sum(s.minutes) AS minutes
       FROM player_match_position s JOIN matches m ON m.match_id = s.match_id
       WHERE s.team_id = ? AND m.comp_season = ?
       GROUP BY s.player_id, s.position`,
      [teamId, compSeason],
    );
    return buildXi(
      top.formation,
      used.size,
      formations.length,
      shape,
      new Set(players.map((p) => p.player_id)),
      spells,
    );
  }

  whatIf(req: WhatIfRequest): Promise<WhatIfResult> {
    return this.duck.withConnection(async (db) => {
      const team = await this.team(db, req.teamId, req.comp);
      // The slot ids depend on the team's formation, so a slot is checked against its own lineup.
      const lineup = await this.buildLineup(db, req.teamId, team.comp_season);
      if (!lineup.slots.some((s) => s.slot_id === req.slot))
        throw new BadRequestException(`Unknown slot "${req.slot}" for team ${req.teamId}.`);
      const outgoing = await this.playerSeason(db, req.outgoingId, team.comp_season, req.teamId);
      const incoming = await this.playerSeason(db, req.incomingId, req.incomingComp);
      const unavailable = (reason: string): WhatIfResult => ({
        available: false,
        reason,
        current: null,
        projected: null,
        delta: null,
        range: null,
        range_reason: null,
        outgoing: null,
        incoming: null,
        matches: null,
        assumptions: [],
        caveat: CAVEAT,
        badge: 'Estimate',
      });

      if (req.outgoingId === req.incomingId)
        return unavailable('Outgoing and incoming are the same player, so nothing changes.');

      const [outRates, inRates] = await Promise.all([
        this.rates(db, outgoing),
        this.rates(db, incoming),
      ]);
      const outContribution = outRates && contributionPer90(outRates, req.finishingRegresses);
      const inContribution = inRates && contributionPer90(inRates, req.finishingRegresses);
      if (!outContribution || !inContribution) {
        const who = !outContribution ? outgoing.name : incoming.name;
        return unavailable(
          `No per-90 figures for ${who}: their minutes are unknown or under the bar for published rates.`,
        );
      }

      const finishKey = req.finishingRegresses ? 'npxg' : 'np_goals';
      const [outSpread, inSpread] = await Promise.all([
        this.spread(db, outgoing, finishKey),
        this.spread(db, incoming, finishKey),
      ]);
      const result = estimate({
        outgoing: outContribution,
        incoming: inContribution,
        minutesShare: req.minutesShare,
        adjustment: req.adjustment,
        matches: team.matches,
        teamXgForPerMatch:
          team.xg_for === null || team.matches === 0 ? null : team.xg_for / team.matches,
        outgoingSpread: outSpread,
        incomingSpread: inSpread,
      });

      const line = (p: PlayerSeason, c: Contribution) => ({
        player_id: p.player_id,
        name: p.name,
        comp_season: p.comp_season,
        contribution_per90: c.per90,
      });
      return {
        available: true,
        reason: null,
        current: { xg_for_per_match: result.currentPerMatch },
        projected: { xg_for_per_match: result.projectedPerMatch },
        delta: {
          xg_for_per_match: result.deltaPerMatch,
          season_goals: result.deltaSeasonGoals,
          xg_against: { available: false, reason: XG_AGAINST_REASON },
        },
        range: result.range && {
          xg_for_per_match_low: result.range.perMatchLow,
          xg_for_per_match_high: result.range.perMatchHigh,
          season_goals_low: result.range.seasonLow,
          season_goals_high: result.range.seasonHigh,
          method:
            "80% posterior predictive range. Each player's rate is shrunk towards their position group (empirical Bayes, fitted in data/ml/ml/shrinkage), then the noise of the minutes they would play is added. On an odd/even split of the season the same interval covered about 4 in 5 realised values; the old split-half range covered 37% of the 68% it claimed. The range is centred on the shrunk difference and widened to hold the headline figure.",
        },
        range_reason: result.range
          ? null
          : 'No range: one of the players has no shrinkage estimate for goals, xG or xA in this season, so there is no honest interval.',
        outgoing: line(outgoing, outContribution),
        incoming: line(incoming, inContribution),
        matches: team.matches,
        assumptions: [
          `Contribution = ${req.finishingRegresses ? 'non-penalty xG' : 'non-penalty goals'} + expected assists (xA), per 90 minutes.`,
          req.finishingRegresses
            ? 'Finishing regresses: chance quality (npxG) replaces actual goals, so a hot or cold finishing season is not carried forward.'
            : 'Finishing persists: actual non-penalty goals are carried forward as they were.',
          `The incoming player plays ${Math.round(req.minutesShare * 100)}% of the slot's minutes; the outgoing player plays the same share elsewhere in the model, so the change scales by it.`,
          `League-strength adjustment x${req.adjustment} is applied to the whole change.`,
          MATCHES_NOTE(team.matches),
          ...outContribution.notes.map((n) => `${outgoing.name}: ${n}`),
          ...inContribution.notes.map((n) => `${incoming.name}: ${n}`),
        ],
        caveat: CAVEAT,
        badge: 'Estimate',
      };
    });
  }

  private async team(db: Db, teamId: number, comp?: string): Promise<TeamSeason> {
    const rows = await db.all<TeamSeason>(
      `SELECT t.name, ts.comp_season, ts.matches::INTEGER AS matches, ts.xg_for
       FROM team_season ts JOIN teams t ON t.team_id = ts.team_id AND t.comp_season = ts.comp_season
       WHERE ts.team_id = ?
       ORDER BY ts.matches DESC, ts.comp_season`,
      [teamId],
    );
    if (rows.length === 0) throw new NotFoundException(`No team with id ${teamId}.`);
    const team = comp ? rows.find((r) => r.comp_season === comp) : rows[0];
    if (!team)
      throw new NotFoundException(`Team ${teamId} has no matches in competition-season "${comp}".`);
    return team;
  }

  /** One player-season: the named season (and team when given), else the one with most minutes. */
  private async playerSeason(
    db: Db,
    playerId: number,
    comp?: string,
    teamId?: number,
  ): Promise<PlayerSeason> {
    const rows = await db.all<PlayerSeason>(
      `SELECT ps.player_id::INTEGER AS player_id, p.name, ps.comp_season, sum(ps.minutes) AS minutes
       FROM player_season ps JOIN players p ON p.player_id = ps.player_id
       WHERE ps.player_id = ? ${comp ? 'AND ps.comp_season = ?' : ''} ${teamId === undefined ? '' : 'AND ps.team_id = ?'}
       GROUP BY ps.player_id, p.name, ps.comp_season
       ORDER BY minutes DESC, ps.comp_season
       LIMIT 1`,
      [playerId, ...(comp ? [comp] : []), ...(teamId === undefined ? [] : [teamId])],
    );
    const row = rows[0];
    if (!row) {
      throw new NotFoundException(
        teamId === undefined
          ? `No player ${playerId}${comp ? ` in "${comp}"` : ''}.`
          : `Player ${playerId} did not play for team ${teamId} in "${comp}".`,
      );
    }
    return row;
  }

  /** Per-90 rates, or null when the player has no per-90 rows at all (under the minutes bar). */
  private async rates(db: Db, p: PlayerSeason): Promise<PlayerRates | null> {
    const rows = await db.all<{ metric_id: string; per90: number | null }>(
      `SELECT metric_id, per90 FROM player_season_metric WHERE comp_season = ? AND player_id = ?`,
      [p.comp_season, p.player_id],
    );
    if (rows.length === 0) return null;
    const get = (id: string): number | null => rows.find((r) => r.metric_id === id)?.per90 ?? null;
    return { np_goals: get('np_goals'), npxg: get('npxg'), xa: get('xa') };
  }

  /** Shrunk rate and spread of finishing (goals or npxG) plus xA; null when either row is missing. */
  private async spread(db: Db, p: PlayerSeason, finishKey: string) {
    const rows = await db.all<ShrunkRate & { metric_id: string }>(
      `SELECT metric_id, shrunk, post_sd, unit_var FROM player_season_shrunk
       WHERE comp_season = ? AND player_id = ? AND metric_id IN (?, 'xa')`,
      [p.comp_season, p.player_id, finishKey],
    );
    const get = (id: string): ShrunkRate | null => rows.find((r) => r.metric_id === id) ?? null;
    const finish = get(finishKey);
    const xa = get('xa');
    return finish && xa ? spreadOf(finish, xa) : null;
  }
}
