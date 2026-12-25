/**
 * Chat personas: a framing the user picks.
 *
 * Design position: a persona changes which tools the agent reaches for first and how the writer
 * frames an answer, never what it may claim. The writer's rules and the check on every answer are
 * the same for each, so a persona cannot loosen a grounding rule. The starter questions shown for
 * each persona live with the drawer's copy (`apps/web/lib/strings.ts`).
 */
import { z } from 'zod';

export const PERSONAS = ['scouting', 'opposition', 'match', 'season'] as const;
export type Persona = (typeof PERSONAS)[number];
export const personaSchema = z.enum(PERSONAS);

interface PersonaDef {
  /** Added to the looking-up brief. */
  lookup: string;
  /** Added to the writer's brief. */
  framing: string;
}

const PERSONA_DEFS: Record<Persona, PersonaDef> = {
  scouting: {
    lookup:
      'The user is a scout looking for players: reach for rank_players and player_report first.',
    framing:
      'The user is a scout looking for players. Frame the answer around individual players: what a player does well, where the data is thin, and who else fits the same profile. Say when a player has few minutes.',
  },
  opposition: {
    lookup:
      'The user is preparing to face a team: reach for team_report first, then player_report for the players that stand out.',
    framing:
      'The user is preparing to face a team. Frame the answer around the team as an opponent: how it creates and concedes chances and where it is weak. Describe tendencies the figures show; do not predict what the team will do.',
  },
  match: {
    lookup:
      'The user is looking at a match or a short run of matches: reach for find_matches first.',
    framing:
      'The user is looking at a single match or a short run of matches. Frame the answer around what happened in those matches, not season averages, and when it rests on several matches, say how many.',
  },
  season: {
    lookup: 'The user is reviewing a whole season: reach for team_report and rank_teams first.',
    framing:
      'The user is reviewing a whole season. Frame the answer around the table, trends across the season and how results compare with the chances created and conceded.',
  },
};

/** The writer's addition for a persona; empty when none was chosen, so the default brief is unchanged. */
export function personaSuffix(persona: Persona | undefined): string {
  return persona ? `\n${PERSONA_DEFS[persona].framing}` : '';
}

/** The looking-up brief's addition. */
export function personaLookup(persona: Persona | undefined): string {
  return persona ? `\n${PERSONA_DEFS[persona].lookup}` : '';
}
