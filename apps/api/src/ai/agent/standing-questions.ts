/**
 * Which prepared answer a question means, however it was reached.
 *
 * Design position: the same question is offered in several places. "How is this player doing this
 * season?" on a player's page and "How is Jamie Vardy playing?" under an answer ask for one thing,
 * so they share one saved answer. Only the app's own wordings are recognised, and only with a full
 * name in them: such a question means the same at any point of a conversation. Anything else is
 * left as it was asked.
 */
import { CHAT_PAGE_STARTERS, CHAT_PERSONA_STARTERS } from '@scoutlens/shared';
import type { ChatRequestDto } from './chat.schemas';
import { fold } from './data/resolve';
import { PERSONAS, type Persona } from './personas';

/** The persona the web uses on a player's page and on a team's until the reader picks another. */
export const PAGE_PERSONA = { player: 'scouting', team: 'opposition' } as const satisfies Record<
  string,
  Persona
>;

type Kind = keyof typeof PAGE_PERSONA;

export interface Subjects {
  /** The season the app opens on: naming it in a request picks nothing. */
  comp: string;
  /** Ids by folded name; a name two people share is left out. */
  player: ReadonlyMap<string, number>;
  team: ReadonlyMap<string, { id: number; name: string }>;
}

/** A name or question with accents, apostrophes and closing marks out of the way. */
export const foldName = (text: string): string =>
  fold(text)
    .replace(/[\s?!,;:\u2026]+$/, '')
    .trim();

const PLAYER_VIEWS = new Set(['player', 'similar', 'report']);

const [playerForm, playerLike, playerWeak] = CHAT_PAGE_STARTERS.player;
const [teamForm, teamWeak, teamChances] = CHAT_PAGE_STARTERS.team;

/** Wordings that name a player or a team, and the page question each one is. */
const NAMED: ReadonlyArray<{ kind: Kind; pattern: RegExp; question: string }> = [
  { kind: 'player', pattern: /^how is (.+) playing$/, question: playerForm },
  { kind: 'player', pattern: /^who plays like (.+)$/, question: playerLike },
  { kind: 'player', pattern: /^where is (.+) weakest$/, question: playerWeak },
  { kind: 'team', pattern: /^how (?:is|are) (.+) doing$/, question: teamForm },
  { kind: 'team', pattern: /^how did (.+) do this season$/, question: teamForm },
  { kind: 'team', pattern: /^where (?:is|are) (.+) weakest$/, question: teamWeak },
  {
    kind: 'team',
    pattern: /^how (?:is|are) (.+) creating (?:their )?chances$/,
    question: teamChances,
  },
];

/** Wordings about a team with no page question of their own: asked from home, under one persona. */
export const TEAM_QUESTIONS = [
  { persona: 'match', ask: (team: string) => `Which stretch of matches changed ${team}'s season?` },
  { persona: 'match', ask: (team: string) => `How did ${team} do in their last matches?` },
  { persona: 'season', ask: (team: string) => `Did ${team} over or under perform their chances?` },
] as const satisfies ReadonlyArray<{ persona: Persona; ask: (team: string) => string }>;

const PERSONA_OF = new Map<string, { persona: Persona; question: string }>(
  PERSONAS.flatMap((persona) =>
    CHAT_PERSONA_STARTERS[persona].map((q) => [foldName(q), { persona, question: q }] as const),
  ),
);

const request = (
  question: string,
  persona: Persona,
  context: ChatRequestDto['context'],
): ChatRequestDto => ({ messages: [{ role: 'user', content: question }], context, persona });

/** The request the prepared answer is filed under, or null when this is no standing question. */
export function standingRequest(body: ChatRequestDto, subjects: Subjects): ChatRequestDto | null {
  const last = body.messages.at(-1);
  // A card in focus, or a season picked by hand, changes what the question is about.
  if (!last || last.role !== 'user' || body.focus) return null;
  if (body.context?.comp && body.context.comp !== subjects.comp) return null;
  const asked = foldName(last.content);

  const starter = PERSONA_OF.get(asked);
  if (starter) return request(starter.question, starter.persona, { view: 'home' });

  const { view, id } = body.context ?? {};
  if (body.messages.length === 1 && id !== undefined && view && PLAYER_VIEWS.has(view)) {
    const question = CHAT_PAGE_STARTERS.player.find((q) => foldName(q) === asked);
    if (question && (body.persona ?? PAGE_PERSONA.player) === PAGE_PERSONA.player)
      return request(question, PAGE_PERSONA.player, { view: 'player', id });
  }

  for (const { kind, pattern, question } of NAMED) {
    const name = pattern.exec(asked)?.[1];
    if (!name) continue;
    const found = kind === 'player' ? subjects.player.get(name) : subjects.team.get(name)?.id;
    if (found !== undefined)
      return request(question, PAGE_PERSONA[kind], { view: kind, id: found });
  }
  for (const { name } of subjects.team.values()) {
    for (const { persona, ask } of TEAM_QUESTIONS)
      if (foldName(ask(name)) === asked) return request(ask(name), persona, { view: 'home' });
  }
  return null;
}
