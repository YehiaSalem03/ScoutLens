/**
 * Who "this player", "this team", "this match" and "these players" are on the page the panel is
 * open on.
 *
 * Design position: the tools take names, so the page's ids are turned into names here, through the
 * services the page itself reads. A page whose id cannot be read still gives the model the id; it
 * never fails the turn.
 */
import type { ToolEntity } from './agent-state';
import type { PageLine } from './brief';
import type { AgentDeps } from './tools';

export interface PageContext {
  view: string;
  id?: number | undefined;
  /** Up to three players, on the compare page. */
  ids?: readonly number[] | undefined;
  comp?: string | undefined;
}

export interface Page {
  line: PageLine | undefined;
  entities: ToolEntity[];
}

const PLAYER_VIEWS = new Set(['player', 'similar', 'report', 'compare']);
const MATCH_VIEWS = new Set(['replay', 'match']);

async function read(deps: AgentDeps, context: PageContext): Promise<ToolEntity[]> {
  const ids = context.ids?.length ? context.ids : context.id !== undefined ? [context.id] : [];
  const [first] = ids;
  if (first === undefined) return [];
  if (MATCH_VIEWS.has(context.view)) {
    const detail = await deps.matches.detail(first);
    return [detail.home, detail.away].map((t) => ({ kind: 'team', id: t.team_id, name: t.name }));
  }
  if (context.view === 'team') {
    const header = await deps.teams.header(first, context.comp);
    return [{ kind: 'team', id: first, name: header.name }];
  }
  if (!PLAYER_VIEWS.has(context.view)) return [];
  const headers = await Promise.all(ids.map((id) => deps.players.header(id, context.comp)));
  return headers.map((h) => ({ kind: 'player', id: h.player_id, name: h.name }));
}

export async function describePage(
  deps: AgentDeps,
  context: PageContext | undefined,
): Promise<Page> {
  if (!context) return { line: undefined, entities: [] };
  let entities: ToolEntity[] = [];
  try {
    entities = (await read(deps, context)).filter((e) => typeof e.name === 'string' && e.name);
  } catch {
    // An id the database does not know: the model is left with the id alone.
  }
  return { line: { ...context, names: entities.map((e) => e.name) }, entities };
}
