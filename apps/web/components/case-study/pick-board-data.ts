/**
 * The study slimmed to what the pick board's client layer shows: places as percentages of the
 * board and finished sentences. Built on the server.
 */
import { positionLabel } from '@/lib/format';
import type { CaseStudy } from '@/lib/api';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { profileHref } from './format';
import { pickBoard, type PickBoard } from './geometry';
import {
  COMBINED_ANCHOR,
  LIST_RULES,
  benchOf,
  boardEntries,
  listOverlap,
  notScored,
  picksOf,
  scoredGroups,
  sourceOf,
  type ListRule,
  type Source,
} from './story';

export interface PickMagnet {
  id: number;
  name: string;
  team: string | null;
  href: string;
  /** The button's accessible name. */
  label: string;
  hit: boolean;
  percentile: string;
  /** One sentence per list that has the player. */
  ranks: Partial<Record<ListRule, string>>;
  /** For a name on the combined shortlist, the list it came from. */
  source?: string;
  /** Percent of the board, flat and upright. */
  flat: { x: number; y: number };
  upright: { x: number; y: number };
  nudged: boolean;
}

export interface PickList {
  rule: ListRule;
  label: string;
  /** Set on a list that was added after the results. */
  tag?: string;
  note: string;
  /** The combined shortlist's names under the list each came from. */
  sources?: { title: string; names: string[] }[];
  bench: string[];
  notScored: string[];
}

export interface PickBoardData {
  /** The page anchor that opens the board on the combined list. */
  combinedAnchor: string;
  lists: PickList[];
  magnets: PickMagnet[];
  flat: { width: number; height: number };
  upright: { width: number; height: number };
  switchLabel: string;
  benchLabel: string;
  notScoredLabel: string;
  nudgedNote: string;
  hitLineNote: string;
  none: string;
  hit: string;
  miss: string;
  profile: string;
}

/** The two layouts of the board, shared by the backdrop and the magnets over it. */
export function pickLayouts(study: CaseStudy): { flat: PickBoard; upright: PickBoard } {
  const entries = boardEntries(study);
  const groups = scoredGroups(study);
  return {
    flat: pickBoard(entries, groups, study.hit_percentile, 'horizontal'),
    upright: pickBoard(entries, groups, study.hit_percentile, 'vertical'),
  };
}

export function pickBoardData(study: CaseStudy, layouts = pickLayouts(study)): PickBoardData {
  const W = caseStudyStrings.whole;
  const { flat, upright } = layouts;
  const entries = new Map(boardEntries(study).map((e) => [e.player_id, e]));
  const percent = (board: PickBoard, spot: { x: number; y: number }) => ({
    x: (spot.x / board.width) * 100,
    y: (spot.y / board.height) * 100,
  });
  const uprightById = new Map(upright.magnets.map((m) => [m.player_id, m]));

  const magnets = flat.magnets.map((spot): PickMagnet => {
    const entry = entries.get(spot.player_id)!;
    const ranks: PickMagnet['ranks'] = {};
    for (const rule of LIST_RULES) {
      const rank = entry.ranks[rule];
      if (rank !== undefined) ranks[rule] = W.rank(caseStudyStrings.rules[rule], rank);
    }
    return {
      id: entry.player_id,
      name: entry.player_name,
      team: entry.team_name,
      href: profileHref(entry.player_id, study.comp_season),
      label: W.magnet(entry.player_name, positionLabel(entry.position_group), entry.hit),
      hit: entry.hit,
      percentile: W.percentile(entry.percentile),
      ranks,
      ...(ranks.combined ? { source: W.from[sourceOf(study, entry.player_id)] } : {}),
      flat: percent(flat, spot),
      upright: percent(upright, uprightById.get(spot.player_id)!),
      nudged: spot.nudged,
    };
  });

  const sources = (): PickList['sources'] => {
    const names: Record<Source, string[]> = { both: [], scoutlens: [], goals_assists: [] };
    for (const p of picksOf(study, 'combined'))
      names[sourceOf(study, p.player_id)].push(p.player_name);
    return (Object.keys(names) as Source[])
      .filter((source) => names[source].length > 0)
      .map((source) => ({ title: W.from[source], names: names[source] }));
  };
  const note = (rule: ListRule): string => {
    if (rule === 'scoutlens') return W.scoutlensTone;
    if (rule === 'combined') return W.combinedTone;
    const { shared, of } = listOverlap(study, rule, 'scoutlens');
    return `${W.overlap(shared, of)} ${W.otherTone}`;
  };

  const lists = LIST_RULES.filter((rule) => picksOf(study, rule).length > 0).map((rule) => {
    return {
      rule,
      label: caseStudyStrings.rules[rule],
      ...(rule === 'combined' ? { tag: caseStudyStrings.addedLater, sources: sources() } : {}),
      note: note(rule),
      bench: benchOf(study, rule).map((p) => p.player_name),
      notScored: notScored(study, rule).map((p) => p.player_name),
    };
  });

  return {
    combinedAnchor: COMBINED_ANCHOR,
    lists,
    magnets,
    flat: { width: flat.width, height: flat.height },
    upright: { width: upright.width, height: upright.height },
    switchLabel: W.switch,
    benchLabel: W.bench,
    notScoredLabel: W.notScored,
    nudgedNote: W.nudged,
    hitLineNote: W.hitLine(study.hit_percentile),
    none: W.none,
    hit: W.hit,
    miss: W.miss,
    profile: W.profile,
  };
}
