import { metricById, POSITION_GROUPS, TUNABLES } from '@scoutlens/shared';
import { z } from 'zod';
import { CardBuilder } from '../../../cards/card';
import { SORT_KEYS, playerSearchQuerySchema } from '../../../search/search.schemas';
import type { ToolEntity } from '../agent-state';
import { defineTool, describePlayer } from './types';

/**
 * Sort keys the agent may use: every search sort key except the panel metrics (aerials and later),
 * which keeps the tool schema, and so the first call's size, where the ADR 0011 trim left it.
 */
const AGENT_SORT_KEYS = SORT_KEYS.filter((k) => !metricById(k)?.panel) as [string, ...string[]];

/** Key metrics shown per row: enough to rank by, few enough to keep ten rows inside the output cap. */
const METRICS_PER_ROW = 3;

const schema = z.object({
  q: z.string().max(80).optional().describe('Name or nickname fragment.'),
  comp: z.string().max(40).optional().describe('Competition-season id; omit for all.'),
  pos: z
    .enum(POSITION_GROUPS)
    .optional()
    .describe('Position group.'),
  age_min: z.number().min(10).max(60).optional(),
  age_max: z.number().min(10).max(60).optional(),
  min_minutes: z
    .number()
    .min(0)
    .max(10_000)
    .optional()
    .describe('Least minutes.'),
  sort: z
    .enum(AGENT_SORT_KEYS)
    .optional()
    .describe('minutes, age, name or a metric id (by percentile). Default minutes.'),
  dir: z.enum(['asc', 'desc']).optional(),
  limit: z
    .number()
    .int()
    .min(1)
    .max(TUNABLES.ai.agentToolMaxRows.value)
    .optional()
    .describe('Default 5.'),
});

export const searchPlayersTool = defineTool({
  name: 'search_players',
  description:
    'Find players by name, position, age, minutes or metric. Returns ids for the other tools plus key metrics. Use first to turn a name into an id.',
  schema,
  async run(args, deps) {
    const queryFor = (args: z.infer<typeof schema>) =>
      playerSearchQuerySchema.parse({
        ...(args.q ? { q: args.q } : {}),
        ...(args.comp ? { comp: args.comp } : {}),
        ...(args.pos ? { pos: args.pos } : {}),
        ...(args.age_min !== undefined ? { ageMin: args.age_min } : {}),
        ...(args.age_max !== undefined ? { ageMax: args.age_max } : {}),
        ...(args.min_minutes !== undefined ? { minMinutes: args.min_minutes } : {}),
        ...(args.sort ? { sort: args.sort } : {}),
        ...(args.dir ? { dir: args.dir } : {}),
        page: 1,
        pageSize: args.limit ?? 5,
      });
    const filters = describeFilters(args);
    let page = await deps.search.searchPlayers(queryFor(args));
    // A name plus filters that exclude that player (a position carried over from an earlier
    // question, say) finds nobody; the name is what the user meant, so look it up alone.
    let relaxed = false;
    if (page.total === 0 && args.q && filters.length > 1) {
      page = await deps.search.searchPlayers(
        queryFor({ q: args.q, ...(args.limit ? { limit: args.limit } : {}) }),
      );
      relaxed = page.total > 0;
    }
    const rows = page.items.map((p) => {
      const row: Record<string, unknown> = {
        label: p.name,
        player_id: p.player_id,
        minutes: p.minutes,
        matches: p.matches,
      };
      if (p.age !== null) row['age'] = p.age;
      for (const m of p.key_metrics
        .filter((k) => (k.per90 ?? k.total) !== null)
        .slice(0, METRICS_PER_ROW)) {
        row[`${m.metric_id}_${m.kind === 'rate' ? 'pct' : 'per90'}`] =
          m.kind === 'rate' ? m.total : m.per90;
        if (m.percentile !== null) row[`${m.metric_id}_percentile`] = m.percentile;
      }
      return row;
    });
    const entities: ToolEntity[] = page.items.map((p) => ({
      kind: 'player',
      id: p.player_id,
      name: p.name,
      ...(describePlayer(p.position_group, p.role_label)
        ? { descriptor: describePlayer(p.position_group, p.role_label) as string }
        : {}),
    }));
    const card = new CardBuilder({
      id: 'search_players',
      title: 'Player search',
      type: 'table',
      subtitle: `${page.items.length} of ${page.total} matching players`,
      rows,
      emptyReason: rows.length === 0 ? 'No player matches those filters.' : null,
      meta: { total: page.total },
    });
    if (relaxed) card.note(`Nobody matched ${filters.join(', ')}, so these match the name alone.`);
    if (page.age_unknown_excluded)
      card.note(`${page.age_unknown_excluded} players were left out because their age is unknown.`);
    return {
      title: `Searched players (${page.items.length} of ${page.total})`,
      summary:
        rows.length === 0
          ? `No player matches ${filters.length > 0 ? filters.join(', ') : 'that search'}.`
          : `${relaxed ? `Nobody matched ${filters.join(', ')}; by name alone, found` : 'Found'} ${page.total} matching players; the first ${page.items.length} are ${page.items.map((p) => p.name).join(', ')}.`,
      entities,
      cards: [card.toCard()],
      caveats: [],
    };
  },
});

/** The filters a search used, in words the model and the reader can check (`name "x"`, `position AM_W`). */
function describeFilters(args: z.infer<typeof schema>): string[] {
  const out: string[] = [];
  if (args.q) out.push(`name "${args.q}"`);
  if (args.comp) out.push(`competition ${args.comp}`);
  if (args.pos) out.push(`position ${args.pos}`);
  if (args.age_min !== undefined) out.push(`age at least ${args.age_min}`);
  if (args.age_max !== undefined) out.push(`age at most ${args.age_max}`);
  if (args.min_minutes !== undefined) out.push(`at least ${args.min_minutes} minutes`);
  return out;
}
