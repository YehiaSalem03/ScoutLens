/**
 * The buttons under an answer: the writer's checked question first, then questions built in code.
 *
 * Design position: a built follow-up is a fixed template filled with a name the answer actually
 * cited, so a button can only ask about something the user has just seen, and sending it runs the
 * normal chat path with every gate. The persona only orders the templates. A template that would
 * repeat what this turn already looked up is left out.
 */
import { TUNABLES } from '@scoutlens/shared';
import { CHAT_LIMITS } from '../limits';
import { sameQuestion } from './answer';
import { screenQuestion } from './brief';
import type { Persona } from './personas';
import { textOf, type ToolResult } from './results';

type Kind = 'player' | 'team';
type Key = 'similar' | 'profile' | 'compare' | 'summary' | 'weak' | 'matches';
type Template = (names: readonly string[]) => string | null;

const player: Partial<Record<Key, Template>> = {
  similar: (n) => (n[0] ? `Who plays like ${n[0]}?` : null),
  profile: (n) => (n[0] ? `How is ${n[0]} playing?` : null),
  compare: (n) => (n[0] && n[1] ? `Compare ${n[0]} with ${n[1]}.` : null),
};

const team: Partial<Record<Key, Template>> = {
  summary: (n) => (n[0] ? `How is ${n[0]} doing?` : null),
  weak: (n) => (n[0] ? `Where is ${n[0]} weakest?` : null),
  matches: (n) => (n[0] ? `Which stretch of matches changed ${n[0]}'s season?` : null),
};

/** Players first for a scout; teams first for everyone else. */
const ORDER: Record<Persona, Array<[Kind, Key]>> = {
  scouting: [
    ['player', 'compare'],
    ['player', 'similar'],
    ['player', 'profile'],
    ['team', 'summary'],
  ],
  opposition: [
    ['team', 'weak'],
    ['team', 'summary'],
    ['player', 'profile'],
    ['player', 'compare'],
  ],
  match: [
    ['team', 'matches'],
    ['team', 'summary'],
    ['player', 'profile'],
  ],
  season: [
    ['team', 'summary'],
    ['team', 'matches'],
    ['player', 'profile'],
    ['player', 'compare'],
  ],
};

/** The templates this turn has already answered, as `key` or `key:name`. */
function answered(results: readonly ToolResult[]): Set<string> {
  const done = new Set<string>();
  const reports = results.filter((r) => r.tool === 'player_report');
  if (reports.length > 1) done.add('compare');
  for (const r of results) {
    if (r.tool === 'player_report') done.add(`profile:${textOf(r.data['name'])}`);
    if (r.tool === 'team_report') {
      done.add(`summary:${textOf(r.data['team'])}`);
      done.add(`weak:${textOf(r.data['team'])}`);
    }
    if (r.tool === 'find_matches') done.add(`matches:${textOf(r.data['team'])}`);
    if (r.tool === 'rank_players' && (r.args as { similar_to?: string }).similar_to)
      done.add('similar');
  }
  return done;
}

export interface FollowUpInput {
  /** The players and teams the answer named, by their full names. */
  cited: ReadonlyArray<{ kind: string; name: string }>;
  persona?: Persona | undefined;
  asked: string;
  results?: readonly ToolResult[];
  /** The writer's own question, already checked. */
  next?: string | null;
}

export function buildFollowUps({
  cited,
  persona = 'scouting',
  asked,
  results = [],
  next = null,
}: FollowUpInput): string[] {
  const names = (kind: Kind) => [
    ...new Set(cited.filter((c) => c.kind === kind).map((c) => c.name)),
  ];
  const byKind = { player: names('player'), team: names('team') };
  const done = answered(results);
  const out: string[] = next ? [next] : [];
  let built = 0;
  for (const [kind, key] of ORDER[persona]) {
    if (
      built >= CHAT_LIMITS.builtFollowUps.value ||
      out.length >= TUNABLES.agent.maxFollowUps.value
    )
      break;
    const text = (kind === 'player' ? player : team)[key]?.(byKind[kind]);
    if (!text || done.has(key) || done.has(`${key}:${byKind[kind][0]}`)) continue;
    // The writer's own question may already be the comparison.
    if (key === 'compare' && next && byKind[kind].slice(0, 2).every((n) => next.includes(n)))
      continue;
    // A name that happens to trip the cannot-answer screen would send a refused question.
    if (sameQuestion(text, asked) || out.some((q) => sameQuestion(q, text)) || screenQuestion(text))
      continue;
    out.push(text);
    built += 1;
  }
  return out;
}
