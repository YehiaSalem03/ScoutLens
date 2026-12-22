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
  LIST_RULES,
  benchOf,
  boardEntries,
  listOverlap,
  notScored,
  picksOf,
  scoredGroups,
  type ListRule,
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
  /** Percent of the board, flat and upright. */
  flat: { x: number; y: number };
  upright: { x: number; y: number };
  nudged: boolean;
}

export interface PickList {
  rule: ListRule;
  label: string;
  note: string;
  bench: string[];
  notScored: string[];
}

export interface PickBoardData {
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
      flat: percent(flat, spot),
      upright: percent(upright, uprightById.get(spot.player_id)!),
      nudged: spot.nudged,
    };
  });

  const lists = LIST_RULES.filter((rule) => picksOf(study, rule).length > 0).map((rule) => {
    const { shared, of } = listOverlap(study, rule, 'scoutlens');
    return {
      rule,
      label: caseStudyStrings.rules[rule],
      note: rule === 'scoutlens' ? W.scoutlensTone : `${W.overlap(shared, of)} ${W.otherTone}`,
      bench: benchOf(study, rule).map((p) => p.player_name),
      notScored: notScored(study, rule).map((p) => p.player_name),
    };
  });

  return {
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
