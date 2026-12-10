/**
 * Follow-up questions for a chat answer, built in code from the facts the answer cited.
 *
 * Design position: the model never writes a follow-up. Each one is a fixed template filled with a
 * name from an entity fact (a player or a team the answer actually cited), so a button can only
 * ask about something the user has just seen, and sending it runs the normal chat path with every
 * gate. The persona only orders the templates. An answer that cited no entity gets none.
 */
import { TUNABLES } from '@scoutlens/shared';
import type { PublicFact } from '../narration/narrate';
import { screenQuestion } from './brief';
import type { Persona } from './personas';

type Template = (names: readonly string[]) => string | null;

const player: Record<string, Template> = {
  similar: (n) => (n[0] ? `Who plays like ${n[0]}?` : null),
  profile: (n) => (n[0] ? `How is ${n[0]} playing?` : null),
  compare: (n) => (n[0] && n[1] ? `Compare ${n[0]} with ${n[1]}.` : null),
};

const team: Record<string, Template> = {
  summary: (n) => (n[0] ? `How is ${n[0]} doing?` : null),
  weak: (n) => (n[0] ? `Where is ${n[0]} weakest?` : null),
  matches: (n) => (n[0] ? `Which stretch of matches changed ${n[0]}'s season?` : null),
};

/** Players first for a scout; teams first for everyone else. */
const ORDER: Record<Persona, Array<['player' | 'team', string]>> = {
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

function distinctNames(facts: readonly PublicFact[], kind: string): string[] {
  return [
    ...new Set(
      facts
        .filter((f) => f.kind === kind)
        .map((f) => f.display.trim())
        .filter(Boolean),
    ),
  ];
}

/** Up to `agent.maxFollowUps` questions about entities the answer cited, never repeating the last question asked. */
export function buildFollowUps(
  facts: readonly PublicFact[],
  persona: Persona = 'scouting',
  asked = '',
): string[] {
  const names = { player: distinctNames(facts, 'player'), team: distinctNames(facts, 'team') };
  const seen = new Set<string>([asked.trim().toLowerCase()]);
  const out: string[] = [];
  for (const [kind, key] of ORDER[persona]) {
    const text = (kind === 'player' ? player : team)[key]?.(names[kind]);
    // A name that happens to trip the cannot-answer screen would send a refused question.
    if (!text || seen.has(text.toLowerCase()) || screenQuestion(text)) continue;
    seen.add(text.toLowerCase());
    out.push(text);
    if (out.length >= TUNABLES.agent.maxFollowUps.value) break;
  }
  return out;
}
