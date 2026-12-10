/**
 * Chat personas: a framing the user picks, added to the brief through `mode.systemSuffix`.
 *
 * Design position: a persona changes which tools the agent reaches for first and how it frames an
 * answer, never what it may claim. The brief's rules (placeholders only, no invented figures, the
 * cannot-answer list) are untouched and the same validator runs on every persona's answer, so a
 * persona cannot loosen a grounding rule. The starter questions shown for each persona live with
 * the drawer's copy (`apps/web/lib/strings.ts`).
 */
import { z } from 'zod';

export const PERSONAS = ['scouting', 'opposition', 'match', 'season'] as const;
export type Persona = (typeof PERSONAS)[number];
export const personaSchema = z.enum(PERSONAS);

interface PersonaDef {
  /** Appended to the brief's system text; starts with a newline. */
  systemSuffix: string;
}

const PERSONA_DEFS: Record<Persona, PersonaDef> = {
  scouting: {
    systemSuffix: [
      '\nThe user is a scout looking for players. Frame answers around individual players: what a player does well, where the data is thin, and who else fits the same profile.',
      'Reach for search_players, player_profile, find_similar and compare_players first. Say when a player has few minutes, because a short sample limits every figure.',
    ].join('\n'),
  },
  opposition: {
    systemSuffix: [
      '\nThe user is preparing to face a team. Frame answers around the team as an opponent: how it creates and concedes chances, where it is weak and which positions it relies on.',
      'Reach for team_summary first, then player_profile for the players that stand out. Describe tendencies the figures show; do not predict what the team will do.',
    ].join('\n'),
  },
  match: {
    systemSuffix: [
      '\nThe user is looking at a single match or a short run of matches. Frame answers around what happened in those matches, not season averages.',
      'Reach for query_matches and flag_series when a question is about specific matches or a stretch of results. Say how many matches an observation rests on, because a few matches prove little.',
    ].join('\n'),
  },
  season: {
    systemSuffix: [
      '\nThe user is reviewing a whole season. Frame answers around the table, trends across the season and how results compare with the chances created and conceded.',
      'Reach for team_summary and flag_series first. Describe what changed over the season; do not claim why unless a placeholder of kind "cause" supports it.',
    ].join('\n'),
  },
};

/** The brief addition for a persona; empty when none was chosen, so the default prompt is unchanged. */
export function personaSuffix(persona: Persona | undefined): string {
  return persona ? PERSONA_DEFS[persona].systemSuffix : '';
}
