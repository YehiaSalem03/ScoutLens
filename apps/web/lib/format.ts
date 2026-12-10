/**
 * The one place figures, names and codes become display text. Screens never format a raw API
 * value themselves: a float age, a `DM_CM` code or a legal name in a tight column all came from
 * a screen doing its own formatting.
 */
import { POSITION_GROUPS, type PositionGroupId } from '@scoutlens/shared';
import { strings } from './strings';

const DASH = '–';

/** Whole years: ages are stored as fractional years at season start, and nobody says "30.47". */
export function formatAge(age: number | null | undefined): string {
  return age === null || age === undefined || !Number.isFinite(age)
    ? DASH
    : String(Math.floor(age));
}

function isPositionGroup(code: string): code is PositionGroupId {
  return (POSITION_GROUPS as readonly string[]).includes(code);
}

/** `DM_CM` becomes "Midfielder". A missing position is a dash, never the unknown-age string. */
export function positionLabel(group: string | null | undefined): string {
  return group && isPositionGroup(group) ? strings.positions[group] : DASH;
}

/** A formation slot id (`CB2`, `DM_CM1`) as words ("Centre-back 2"); an unrecognised id is returned as it is. */
export function slotName(slotId: string): string {
  const m = /^([A-Z_]+?)(\d*)$/.exec(slotId);
  if (!m || !m[1] || !isPositionGroup(m[1])) return slotId;
  return m[2] ? `${strings.positions[m[1]]} ${m[2]}` : strings.positions[m[1]];
}

/** What a person calls the player: the nickname when there is one, else the legal name. */
export function displayName(p: { name: string; nickname?: string | null }): string {
  const nick = p.nickname?.trim();
  return nick ? nick : p.name;
}

/** A per-90 figure with its unit once: rates carry `%`, counts read "3.87 per 90". */
export function formatPer90(value: number, unit: string): string {
  return unit === '%' ? `${value.toFixed(1)}%` : `${value.toFixed(2)} per 90`;
}

/** One decimal with an explicit sign, so a direction is never carried by colour alone. */
export function signed(n: number, digits = 1): string {
  return `${n >= 0 ? '+' : '-'}${Math.abs(n).toFixed(digits)}`;
}

interface CompInfo {
  comp_season: string;
  competition?: string | null;
  competition_name?: string | null;
  season?: string | null;
  season_name?: string | null;
}

/**
 * "Premier League 2015/2016" for a competition-season id. `known` is whatever list the screen has
 * (meta competitions, a player's seasons); an id nobody can name becomes "Competition 2, season 27"
 * instead of the raw `2_27`.
 */
export function compLabel(compSeason: string, known: readonly CompInfo[] = []): string {
  const hit = known.find((c) => c.comp_season === compSeason);
  const named = hit
    ? [hit.competition ?? hit.competition_name, hit.season ?? hit.season_name]
        .filter(Boolean)
        .join(' ')
    : '';
  if (named) return named;
  const m = /^(\d+)[_/](\d+)$/.exec(compSeason);
  return m ? `Competition ${m[1]}, season ${m[2]}` : compSeason;
}

/** Raw StatsBomb event types as the labels a fan would use ("Ball Receipt*" -> "Ball receipt"). */
const EVENT_LABELS: Record<string, string> = {
  'Ball Receipt*': 'Ball receipt',
  'Ball Recovery': 'Ball recovery',
  Carry: 'Carry',
  Pass: 'Pass',
  Shot: 'Shot',
  Pressure: 'Pressure',
  Duel: 'Duel',
  Clearance: 'Clearance',
  Interception: 'Interception',
  Block: 'Block',
  'Foul Committed': 'Foul',
  'Foul Won': 'Foul won',
  Dribble: 'Dribble',
  'Dribbled Past': 'Dribbled past',
  Miscontrol: 'Miscontrol',
  Dispossessed: 'Dispossessed',
  'Goal Keeper': 'Goalkeeper action',
  Substitution: 'Substitution',
  'Tactical Shift': 'Tactical change',
  'Starting XI': 'Starting XI',
  'Half Start': 'Half start',
  'Half End': 'Half end',
  'Injury Stoppage': 'Injury stoppage',
  Offside: 'Offside',
  'Own Goal Against': 'Own goal',
  'Own Goal For': 'Own goal',
  'Referee Ball-Drop': 'Referee ball-drop',
  Shield: 'Shield',
  '50/50': '50/50 duel',
  'Bad Behaviour': 'Bad behaviour',
  'Player On': 'Player back on',
  'Player Off': 'Player off',
};

export function eventLabel(type: string): string {
  const known = EVENT_LABELS[type];
  if (known) return known;
  const clean = type.replace(/\*+$/, '').trim();
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase() : type;
}
