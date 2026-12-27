/**
 * The table or comparison card shown under an answer, chosen by rule from the tool rows.
 *
 * Design position: which table helps follows from what was looked up (two reports make a
 * comparison, a ranking makes a shortlist), so no model call is spent on asking for one and a
 * card can only hold what a tool returned.
 */
import { TUNABLES, ordinal, type Card } from '@scoutlens/shared';
import { CardBuilder } from '../../cards/card';
import { isFigure, RATING_UNIT, type Figure } from './data/figures';
import { shortPool, wholeScore } from './rating-notes';
import { measureOf, recordOf, rowsOf, shown, textOf, type ToolResult } from './results';

const MAX_COMPARED = 3;
/** A report's rating rows are named for what they are, not by their figures' long labels. */
const RATING_ROWS: Record<string, string> = { rating: 'Rating', rating_rank: 'Rating rank' };

interface Column {
  key: string;
  label: string;
}

function table(
  id: string,
  title: string,
  columns: Column[],
  rows: Record<string, unknown>[],
): Card | null {
  if (rows.length === 0) return null;
  return new CardBuilder({ id, title, type: 'table', rows, meta: { columns } }).toCard();
}

/** A cell with the percentile beside it, where the figure has one, and its pool if narrower. */
function cell(value: unknown): string | null {
  if (!isFigure(value)) return null;
  if (value.unit === RATING_UNIT) return wholeScore(value);
  // A rating rank is read against the size of its group.
  if (value.of !== undefined) return `${ordinal(value.value)} of ${value.of}`;
  const text = shown(value);
  if (value.percentile === undefined) return text;
  const among = value.pool ? ` among ${shortPool(value.pool)}` : '';
  return `${text} (${ordinal(Math.round(value.percentile))}${among})`;
}

/** Figures of one report, keyed by where they sit, so two reports line up row by row. */
function playerFigures(data: Record<string, unknown>): Map<string, unknown> {
  const rating = recordOf(data['position_rating']);
  const out = new Map<string, unknown>([
    ['age', data['age']],
    ['minutes', data['minutes']],
    ['rating', rating['rating']],
    ['rating_rank', rating['rank']],
  ]);
  for (const group of Object.values(recordOf(data['metric_groups'])))
    for (const [id, value] of Object.entries(recordOf(group))) out.set(id, value);
  return out;
}

function teamFigures(data: Record<string, unknown>): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const section of ['results', 'style'])
    for (const [id, value] of Object.entries(recordOf(data[section])))
      out.set(id, isFigure(value) ? value : recordOf(value)['value']);
  return out;
}

function comparison(
  id: string,
  title: string,
  reports: ReadonlyArray<{ name: string; figures: Map<string, unknown> }>,
): Card | null {
  const columns: Column[] = [
    { key: 'measure', label: 'Measure' },
    ...reports.map((r, i) => ({ key: `c${i}`, label: r.name })),
  ];
  const keys = [...new Set(reports.flatMap((r) => [...r.figures.keys()]))];
  const rows = keys.flatMap((key) => {
    const at = reports.findIndex((r) => isFigure(r.figures.get(key)));
    if (at === -1) return [];
    const report = reports[at] as (typeof reports)[number];
    const row: Record<string, unknown> = {
      measure: RATING_ROWS[key] ?? measureOf(report.figures.get(key) as Figure, report.name),
    };
    reports.forEach((r, i) => (row[`c${i}`] = cell(r.figures.get(key))));
    return [row];
  });
  return table(id, title, columns, rows);
}

function playerShortlist(result: ToolResult): Card | null {
  const players = rowsOf(result.data['players']);
  const rated = players.some((p) => isFigure(recordOf(p['position_rating'])['rating']));
  const columns = new Map<string, string>([
    ['rank', 'Rank'],
    ['player', 'Player'],
    ['team', 'Team'],
    ...(rated ? [['rating', 'Rating'] as const] : []),
  ]);
  const rows = players.map((p) => {
    const name = textOf(p['name']);
    const row: Record<string, unknown> = {
      rank: shown(p['rank']),
      player: name,
      team: textOf(p['team']),
      ...(rated ? { rating: cell(recordOf(p['position_rating'])['rating']) } : {}),
    };
    for (const [id, value] of [
      ...Object.entries(recordOf(p['metrics'])),
      ...Object.entries(recordOf(p['season_totals'])).map(
        ([key, total]) => [`${key}_total`, total] as const,
      ),
    ]) {
      if (!isFigure(value)) continue;
      columns.set(id, measureOf(value, name));
      row[id] = cell(value);
    }
    row['minutes'] = shown(p['minutes']);
    return row;
  });
  columns.set('minutes', 'Minutes');
  return table(
    'rank_players',
    result.title,
    [...columns].map(([key, label]) => ({ key, label })),
    rows,
  );
}

function teamRanking(result: ToolResult): Card | null {
  const rows = [...rowsOf(result.data['best_first']), ...rowsOf(result.data['worst'])].map((r) => ({
    rank: shown(r['rank']),
    team: textOf(r['team']),
    value: shown(r['value']),
  }));
  const columns = [
    { key: 'rank', label: 'Rank' },
    { key: 'team', label: 'Team' },
    { key: 'value', label: textOf(result.data['measure']) },
  ];
  return table('rank_teams', result.title, columns, rows);
}

function matchList(result: ToolResult): Card | null {
  const pair = (a: unknown, b: unknown): string | null =>
    shown(a) === null || shown(b) === null ? null : `${shown(a)}-${shown(b)}`;
  const rows = rowsOf(result.data['matches']).map((m) => ({
    date: textOf(m['date']),
    venue: textOf(m['venue']),
    opponent: textOf(m['opponent']),
    score: pair(m['goals_for'], m['goals_against']),
    xg: pair(m['xg_for'], m['xg_against']),
  }));
  const columns = [
    { key: 'date', label: 'Date' },
    { key: 'venue', label: 'Venue' },
    { key: 'opponent', label: 'Opponent' },
    { key: 'score', label: 'Score' },
    { key: 'xg', label: 'xG' },
  ];
  return table('find_matches', result.title, columns, rows);
}

const TABLES: Record<string, (result: ToolResult) => Card | null> = {
  rank_players: playerShortlist,
  rank_teams: teamRanking,
  find_matches: matchList,
};

/** A card tool's own cards. `get_card` reads a card already on the user's screen, so none. */
function ownCards(result: ToolResult): Card[] {
  if (result.tool === 'get_card') return [];
  const drawable = result.cards.filter((c) => c.has_data);
  // The series tools lead with a count of what was scanned; the list is what is worth showing.
  const lists = drawable.filter((c) => c.type === 'table');
  return lists.length > 0 ? lists : drawable;
}

/** At most `ai.agentMaxChartsPerTurn` cards: comparisons first, then the lists. */
export function answerCards(results: readonly ToolResult[]): Card[] {
  const reports = (tool: string, nameKey: string, figures: typeof playerFigures) =>
    results
      .filter((r) => r.tool === tool && textOf(r.data[nameKey]))
      .map((r) => ({ name: textOf(r.data[nameKey]), figures: figures(r.data) }))
      .filter((r, i, all) => all.findIndex((o) => o.name === r.name) === i)
      .slice(0, MAX_COMPARED);
  const players = reports('player_report', 'name', playerFigures);
  const teams = reports('team_report', 'team', teamFigures);
  const cards = [
    players.length > 1 ? comparison('compare_players', 'Player comparison', players) : null,
    teams.length > 1 ? comparison('compare_teams', 'Team comparison', teams) : null,
    ...results.map((r) => TABLES[r.tool]?.(r) ?? null),
    ...results.filter((r) => !TABLES[r.tool]).flatMap(ownCards),
  ].filter((c): c is Card => c !== null);
  // Cards are keyed by id, so the same lookup run twice draws once.
  return cards
    .filter((c, i) => cards.findIndex((o) => o.id === c.id) === i)
    .slice(0, TUNABLES.ai.agentMaxChartsPerTurn.value);
}
