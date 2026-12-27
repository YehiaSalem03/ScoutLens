/**
 * The answer when no model's words can be shown: short sentences built from the tool rows.
 *
 * Design position: the reader asked a question, so the fallback states what was found, not that a
 * search ran. Counts take the right plural and ranks read "1st of 20"; a unit that means nothing
 * on its own ("rank", "ratio") is never printed after a number.
 */
import { ordinal } from '@scoutlens/shared';
import { isFigure, type Figure } from './data/figures';
import { wholeScore } from './rating-notes';
import {
  counted,
  measureOf,
  numberOf,
  recordOf,
  rowsOf,
  shown,
  textOf,
  type ToolResult,
} from './results';

const TOP_ROWS = 3;
const METRICS_SHOWN = 2;

const list = (parts: Array<string | null | undefined>, joint = ', '): string =>
  parts.filter(Boolean).join(joint);

/** A measure's label starts lowercase, so a sentence that opens with one is capitalised. */
const sentence = (text: string): string => {
  const out = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.?!]$/.test(out) ? out : `${out}.`;
};

/** "0.52 npxG per 90 (91st percentile)" for one player's figure. */
function worded(figure: Figure, owner: string): string {
  const percentile =
    figure.percentile === undefined
      ? ''
      : ` (${ordinal(Math.round(figure.percentile))} percentile${figure.pool ? ` among ${figure.pool}` : ''})`;
  return `${measureOf(figure, owner)} ${shown(figure)}${percentile}`;
}

/** "1st of 20", from a rank figure whose label says how many were ranked. */
function place(value: unknown): string | null {
  if (!isFigure(value)) return null;
  const of = /rank of (\d+)|position of (\d+)/.exec(value.label);
  const size = of?.[1] ?? of?.[2];
  return `${ordinal(Math.round(value.value))}${size ? ` of ${size}` : ''}`;
}

/** "rated 77 out of 100", from a report's or a list row's position rating. */
function ratedAs(value: unknown): string | null {
  const rating = recordOf(value)['rating'];
  return isFigure(rating) ? `rated ${wholeScore(rating)} out of 100` : null;
}

function ambiguous(data: Record<string, unknown>): string {
  const { query, candidates } = data as { query: string; candidates: unknown };
  const names = rowsOf(candidates).map((c) =>
    c['team'] ? `${textOf(c['name'])} (${textOf(c['team'])})` : textOf(c['name']),
  );
  return `Several names match "${query}": ${names.join(', ')}. Which one did you mean?`;
}

function rankedPlayers(data: Record<string, unknown>): string[] {
  const rows = rowsOf(data['players']).slice(0, TOP_ROWS);
  if (rows.length === 0) return ['No player matches those filters.'];
  return rows.map((row) => {
    const name = textOf(row['name']);
    const values = [
      ...Object.values(recordOf(row['metrics'])),
      ...Object.values(recordOf(row['season_totals'])),
    ]
      .filter(isFigure)
      .map((f) => worded(f, name));
    const said = [ratedAs(row['position_rating']), ...values]
      .filter((v) => v !== null)
      .slice(0, METRICS_SHOWN);
    const figures = said.length > 0 ? said : [counted(row['minutes'], 'minute')];
    const team = textOf(row['team']);
    const rank = numberOf(row['rank']);
    const between = row['between_roles'] ? ' is between roles' : '';
    return sentence(
      `${rank === null ? '' : `${ordinal(rank)}: `}${name}${team ? ` (${team})` : ''}${between}, ${list(figures, ' and ')}`,
    );
  });
}

function playerSentences(data: Record<string, unknown>): string[] {
  const name = textOf(data['name']);
  const about = list([textOf(data['team']), textOf(data['position'])]);
  const minutes = counted(data['minutes'], 'minute');
  const out = [
    sentence(
      `${name}${about ? ` (${about})` : ''}${minutes ? ` has played ${minutes}` : ' is in the data'}`,
    ),
  ];
  const rated = ratedAs(data['position_rating']);
  if (rated) {
    const rank = recordOf(data['position_rating'])['rank'];
    const placed = isFigure(rank) ? `, ${ordinal(rank.value)} of ${rank.of} ${rank.pool}` : '';
    out.push(sentence(`${rated}${placed}`));
    const other = recordOf(recordOf(data['position_rating'])['other_group']);
    const would = other['rank'];
    if (isFigure(would))
      out.push(
        sentence(
          `Between roles: ${ratedAs(other)} as the other kind of midfielder, and would rank ${ordinal(would.value)} of ${would.of} ${would.pool}`,
        ),
      );
  }
  const figures = Object.values(recordOf(data['metric_groups']))
    .flatMap((group) => Object.values(recordOf(group)))
    .filter(isFigure);
  const ranked = figures
    .filter((f) => f.percentile !== undefined)
    .sort((a, b) => (b.percentile as number) - (a.percentile as number));
  if (ranked.length > METRICS_SHOWN) {
    out.push(
      sentence(
        `Strongest: ${ranked
          .slice(0, METRICS_SHOWN)
          .map((f) => worded(f, name))
          .join(', ')}`,
      ),
      sentence(`Weakest: ${worded(ranked.at(-1) as Figure, name)}`),
    );
  } else if (figures.length > 0) {
    out.push(
      sentence(
        figures
          .slice(0, METRICS_SHOWN)
          .map((f) => worded(f, name))
          .join(', '),
      ),
    );
  }
  const finishing = recordOf(data['finishing']);
  const goals = counted(finishing['non_penalty_goals'], 'non-penalty goal');
  const xg = shown(finishing['non_penalty_xg']);
  if (goals && xg) out.push(sentence(`${goals} from ${xg} xG`));
  return out;
}

function teamSentences(data: Record<string, unknown>): string[] {
  const team = textOf(data['team']);
  const results = recordOf(data['results']);
  const position = place(results['league_position']);
  const points = counted(results['points'], 'point');
  const expected = shown(recordOf(results['expected_points'])['value']);
  const out: string[] = [];
  if (points)
    out.push(
      sentence(
        `${team}: ${list([position, `${points}${expected ? `, ${expected} expected` : ''}`], ' with ')}`,
      ),
    );
  const gf = shown(results['goals_for']);
  const ga = shown(results['goals_against']);
  if (gf && ga) out.push(`Goals: ${gf} for and ${ga} against.`);
  for (const [key, words] of [
    ['own_finishing', 'Their own finishing'],
    ['goalkeeping_and_opponent_finishing', 'Goalkeeping and opponent finishing'],
  ] as const) {
    const driver = recordOf(recordOf(data['drivers'])[key]);
    const value = numberOf(driver['goals']);
    const size = shown(driver['goals'])?.replace('-', '');
    if (value === null || value === 0 || !size) continue;
    out.push(
      `${words}: ${size} ${size === '1' ? 'goal' : 'goals'} ${textOf(driver['direction'])}.`,
    );
  }
  return out;
}

function rankedTeams(data: Record<string, unknown>): string[] {
  const rows = rowsOf(data['best_first']).slice(0, TOP_ROWS);
  if (rows.length === 0) return ['No team has a value for that.'];
  const names = rows.map((row) =>
    list([`${ordinal(numberOf(row['rank']) ?? 0)} ${textOf(row['team'])}`, shown(row['value'])]),
  );
  return [sentence(`By ${textOf(data['measure'])}: ${names.join('; ')}`)];
}

function matchSentences(data: Record<string, unknown>): string[] {
  const team = textOf(data['team']);
  const totals = recordOf(data['totals']);
  const matches = rowsOf(data['matches']);
  const out: string[] = [];
  const record = [
    counted(totals['wins'], 'win'),
    counted(totals['draws'], 'draw'),
    counted(totals['losses'], 'loss', 'losses'),
  ];
  if (matches.length > 1) {
    out.push(sentence(`${team} in ${matches.length} matches: ${list(record)}`));
    const xg = [shown(totals['xg_for']), shown(totals['xg_against'])];
    const goals = [shown(totals['goals_for']), shown(totals['goals_against'])];
    if (goals.every(Boolean))
      out.push(
        sentence(
          `Goals ${goals[0]} for and ${goals[1]} against${xg.every(Boolean) ? `, xG ${xg[0]} and ${xg[1]}` : ''}`,
        ),
      );
  }
  if (matches.length <= METRICS_SHOWN) {
    for (const m of matches) {
      const xg = [shown(m['xg_for']), shown(m['xg_against'])];
      out.push(
        sentence(
          `${team} ${shown(m['goals_for'])}-${shown(m['goals_against'])} against ${textOf(m['opponent'])} (${textOf(m['venue'])}) on ${textOf(m['date'])}${xg.every(Boolean) ? `, xG ${xg[0]} to ${xg[1]}` : ''}`,
        ),
      );
    }
  }
  return out;
}

const BUILDERS: Record<string, (data: Record<string, unknown>) => string[]> = {
  rank_players: rankedPlayers,
  player_report: playerSentences,
  team_report: teamSentences,
  rank_teams: rankedTeams,
  find_matches: matchSentences,
};

function sentencesOf(result: ToolResult): string[] {
  const unclear = result.data['ambiguous'];
  if (unclear) return [ambiguous(recordOf(unclear))];
  const build = BUILDERS[result.tool];
  if (build) return build(result.data);
  return result.summary ? [sentence(result.summary)] : [];
}

/** Whole sentences only, up to `maxChars`; a sentence two lookups share is said once. */
/** The same matches looked up for both teams say the same thing twice. */
function withoutRepeats(results: readonly ToolResult[]): ToolResult[] {
  const seen = new Set<string>();
  return results.filter((r) => {
    if (r.tool !== 'find_matches') return true;
    const ids = rowsOf(r.data['matches']).map((m) => String(m['match_id']));
    const key = ids.sort().join(',');
    if (ids.length > 0 && seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function computedSummary(results: readonly ToolResult[], maxChars: number): string {
  let out = '';
  for (const next of new Set(withoutRepeats(results).flatMap(sentencesOf))) {
    const joined = out ? `${out} ${next}` : next;
    if (joined.length > maxChars) break;
    out = joined;
  }
  return out;
}
