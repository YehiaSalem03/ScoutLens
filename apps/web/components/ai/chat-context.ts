/** What the panel tells the API about where a question is asked from. */
import { CHAT_PAGE_STARTERS, CHAT_PERSONA_STARTERS } from '@scoutlens/shared';
import type { ChatContext, ChatFocus, ChatPersona } from '@/lib/api';
import { cleanIds } from '@/lib/compare-params';
import type { AskCardDetail, AskScope } from './chat-events';

/** Which page the panel is open on, so "this player" or "this match" resolves; ids only, never names. */
export function contextFromPath(path: string | null): ChatContext | undefined {
  if (!path) return undefined;
  const [pathPart = '', query] = path.split('?');
  const parts = pathPart.split('/').filter(Boolean);
  const id = Number(parts[1]);
  const hasId = Number.isInteger(id) && id > 0;
  const [section, , sub] = parts;
  if (parts.length === 0) return { view: 'home' };
  if (section === 'players' && hasId)
    return { view: sub === 'similar' ? 'similar' : sub === 'report' ? 'report' : 'player', id };
  if (section === 'teams' && hasId) return { view: 'team', id };
  if (section === 'compare') {
    // The compare page keeps its players in the query, so "these players" needs it.
    const ids = cleanIds((new URLSearchParams(query).get('ids') ?? '').split(',').map(Number));
    return ids.length > 0 ? { view: 'compare', ids } : { view: 'compare' };
  }
  if (section === 'shortlist') return { view: 'shortlist' };
  if (section === 'squad-lab') return { view: 'squad_lab' };
  if (section === 'matches') return hasId ? { view: 'replay', id } : { view: 'replay' };
  return undefined;
}

/** The framing a page suggests until the user picks one: a team page is about an opponent, a match page about matches. */
export function defaultPersona(context: ChatContext | undefined): ChatPersona {
  if (context?.view === 'team') return 'opposition';
  if (context?.view === 'replay') return 'match';
  return 'scouting';
}

/**
 * Starter questions: on a player or team page they are about "this player" or "this team" (the
 * request carries the page's id, so that resolves); anywhere else, or once a persona is picked,
 * they come from the persona.
 */
export function startersFor(
  context: ChatContext | undefined,
  persona: ChatPersona,
  picked: boolean,
): readonly string[] {
  if (!picked) {
    if (context?.view === 'player' || context?.view === 'similar' || context?.view === 'report')
      return CHAT_PAGE_STARTERS.player;
    if (context?.view === 'team') return CHAT_PAGE_STARTERS.team;
  }
  return CHAT_PERSONA_STARTERS[persona];
}

/** The scope of a card with no scope of its own: the page the panel is open on. */
function scopeFromContext(context: ChatContext | undefined): AskScope {
  return context
    ? {
        view: context.view,
        ...(context.id ? { id: context.id } : {}),
        ...(context.ids ? { ids: context.ids } : {}),
      }
    : { view: 'home' };
}

/** The context as of now: the query is read at the moment of asking, since a page rewrites it. */
export function contextNow(path: string | null): ChatContext | undefined {
  return contextFromPath(path && `${path}${window.location.search}`);
}

/** What the API takes as `focus`: the card, and where its figures come from. */
export function focusFrom(detail: AskCardDetail, context: ChatContext | undefined): ChatFocus {
  return {
    card_id: detail.card_id,
    title: detail.title,
    scope: detail.scope ?? scopeFromContext(context),
  };
}
