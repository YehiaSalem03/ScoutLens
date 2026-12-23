/**
 * Where the season board's words go: each player's name and stamp beside the finished magnet.
 *
 * Design position: pure, in the board's own units, so the page, the Home band and the preview image
 * can draw the same words. Flat, a label goes above a hit and below anyone else; upright, beside.
 * A label never crosses the board's edge. It moves a step further out, or to another side, rather
 * than cover a magnet or another label, and it prefers places that cross neither the hit line nor
 * a trail; upright it keeps clear of the line, going above or below the magnet if it must. Widths
 * are estimated from the text, since there is nothing to measure on the server.
 */
import { shortName } from '@scoutlens/shared';
import type { Orientation } from '@/components/pitch/coords';
import type { CaseStudy } from '@/lib/api';
import {
  seasonBoard,
  SEASON_FONT,
  type SeasonBoard,
  type Segment,
  type TextSpot,
} from './geometry';

export interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface LabelInput {
  name: string;
  stamp: string;
  hit: boolean;
}

export interface SeasonLabel {
  anchor: TextSpot['anchor'];
  x: number;
  /** Baseline of the name. */
  nameY: number;
  /** The stamp, wrapped, under the name. */
  stamp: { text: string; y: number }[];
  box: Box;
}

/** Average glyph width as a share of the font size; names are bold, so a little wider. */
const NAME_EM = 0.6;
const TEXT_EM = 0.55;
const LEADING = 1.2;
const EDGE = 0.8;
const GAP = 0.8;
/** Upright: the space kept between a label and the hit line, which runs down the board. */
export const LINE_CLEAR = 1.2;
/** Flat: a stamp wraps at about the space between two players. */
const FLAT_WIDTH_EM = 8.5;

export const textWidth = (text: string, font: number, em = TEXT_EM): number =>
  text.length * font * em;

/** Greedy lines no wider than `width`; a single longer word keeps its own line. */
export function wrap(text: string, width: number, font: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && textWidth(`${last} ${word}`, font) <= width)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

export const overlaps = (a: Box, b: Box): boolean =>
  a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

/** Whether a segment passes through a box (Liang and Barsky's clipping test). */
export function crosses(s: Segment, box: Box): boolean {
  let enter = 0;
  let leave = 1;
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  for (const [p, q] of [
    [-dx, s.x1 - box.x1],
    [dx, box.x2 - s.x1],
    [-dy, s.y1 - box.y1],
    [dy, box.y2 - s.y1],
  ] as const) {
    if (p === 0) {
      if (q < 0) return false;
    } else if (p < 0) enter = Math.max(enter, q / p);
    else leave = Math.min(leave, q / p);
  }
  return enter < leave;
}

/** The box of one line of board text. */
export function textBox(spot: TextSpot, text: string, font: number): Box {
  const width = textWidth(text, font);
  const x1 =
    spot.anchor === 'start' ? spot.x : spot.anchor === 'end' ? spot.x - width : spot.x - width / 2;
  return { x1, y1: spot.y - font * 0.85, x2: x1 + width, y2: spot.y + font * 0.3 };
}

interface Candidate {
  anchor: TextSpot['anchor'];
  x: number;
  top: number;
  /** The widest a line may be there. */
  room: number;
}

type Words = { hitLine: string; cut: string };

export function seasonLabels(
  board: SeasonBoard,
  inputs: readonly LabelInput[],
  orientation: Orientation,
  words: Words,
  font: number = SEASON_FONT[orientation],
): SeasonLabel[] {
  const pass = (keepClear: boolean) => place(board, inputs, orientation, words, font, keepClear);
  if (orientation === 'horizontal') return pass(false).labels;
  const clear = pass(true);
  // A very crowded board gives up the gap to the line before it lets one label cover another.
  return clear.covered ? pass(false).labels : clear.labels;
}

/** One pass, label by label; `covered` says some label found no free place. */
function place(
  board: SeasonBoard,
  inputs: readonly LabelInput[],
  orientation: Orientation,
  words: Words,
  font: number,
  keepClear: boolean,
): { labels: SeasonLabel[]; covered: boolean } {
  let covered = false;
  const flat = orientation === 'horizontal';
  const { width, height, radius, hitRadius } = board;
  const line = font * LEADING;
  const disc = (x: number, y: number, r: number): Box => ({
    x1: x - r,
    y1: y - r,
    x2: x + r,
    y2: y + r,
  });
  const taken: Box[] = [
    ...board.magnets.flatMap((m) => [
      disc(m.after.x, m.after.y, hitRadius),
      disc(m.before.x, m.before.y, radius),
      ...(m.cutLabel ? [textBox(m.cutLabel, words.cut, font)] : []),
    ]),
    textBox(board.hitLabel, words.hitLine, font),
  ];
  const { hitLine } = board;
  const clear: Box | null = !keepClear
    ? null
    : {
        x1: hitLine.x1 - LINE_CLEAR,
        y1: hitLine.y1,
        x2: hitLine.x2 + LINE_CLEAR,
        y2: hitLine.y2,
      };
  const trails: Segment[] = board.magnets.map((m) => ({
    x1: m.before.x,
    y1: m.before.y,
    x2: m.after.x,
    y2: m.after.y,
  }));

  const labels = inputs.map((input, i): SeasonLabel => {
    const at = board.magnets[i]!.after;
    const out = hitRadius + GAP;
    /** Rows of the block for a given room, so its height is known before it is placed. */
    const rows = (room: number) => (input.stamp ? wrap(input.stamp, room, font) : []);
    const heightFor = (room: number) => line * (1 + rows(room).length);

    const beside = (side: 1 | -1, shift: number): Candidate => {
      const x = at.x + side * out;
      const free = side === 1 ? width - EDGE - x : x - EDGE;
      const room = flat ? Math.min(free, FLAT_WIDTH_EM * font) : free;
      return {
        anchor: side === 1 ? 'start' : 'end',
        x,
        top: at.y - heightFor(room) / 2 + shift * line,
        room,
      };
    };
    const stacked = (side: 1 | -1, step: number): Candidate => {
      let room = FLAT_WIDTH_EM * font;
      let x = at.x;
      if (clear) {
        // Upright, above or below also slides sideways, to stay on the magnet's side of the line.
        const [left, right] =
          at.x > hitLine.x1 ? [clear.x2, width - EDGE] : [EDGE, Math.min(clear.x1, width - EDGE)];
        room = Math.min(room, right - left);
        x = Math.max(left + room / 2, Math.min(right - room / 2, x));
      }
      const tall = heightFor(room);
      const top = side === -1 ? at.y - out - tall - step * line : at.y + out + step * line;
      return { anchor: 'middle', x, top, room };
    };

    const inner: 1 | -1 = at.x < width / 2 ? 1 : -1;
    const preferred: 1 | -1 = input.hit ? -1 : 1;
    // A line at a time, far enough to get past a whole label.
    const steps = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    const shifts = [0, -1, 1, -2, 2, -3, 3, -4, 4];
    const candidates = flat
      ? [
          ...steps.map((s) => stacked(preferred, s)),
          ...shifts.flatMap((s) => [beside(1, s), beside(-1, s)]),
          ...steps.map((s) => stacked(preferred === 1 ? -1 : 1, s)),
        ]
      : [
          ...shifts.map((s) => beside(inner, s)),
          ...shifts.map((s) => beside(inner === 1 ? -1 : 1, s)),
          ...(clear
            ? steps.flatMap((s) => [stacked(preferred, s), stacked(-preferred as 1, s)])
            : []),
        ];

    const shaped = candidates.map((c, order) => {
      const lines = rows(c.room);
      const wide = Math.max(
        textWidth(input.name, font, NAME_EM),
        ...lines.map((l) => textWidth(l, font)),
      );
      const x1 = c.anchor === 'start' ? c.x : c.anchor === 'end' ? c.x - wide : c.x - wide / 2;
      const box = { x1, y1: c.top, x2: x1 + wide, y2: c.top + line * (1 + lines.length) };
      const inside =
        box.x1 >= EDGE && box.y1 >= EDGE && box.x2 <= width - EDGE && box.y2 <= height - EDGE;
      const covers = taken.filter((t) => overlaps(box, t)).length;
      // Lines are a preference only (text is haloed), worth a few places down the list; the edge,
      // a magnet or another label are not.
      const cost =
        (inside ? 0 : 1000) +
        covers * 100 +
        (clear && overlaps(box, clear) ? 50 : 0) +
        (crosses(board.hitLine, box) ? 0.2 : 0) +
        (trails.some((t) => crosses(t, box)) ? 0.025 : 0);
      return { c, lines, box, covers, score: cost + order / 100 };
    });
    const best = shaped.reduce((a, b) => (b.score < a.score ? b : a));

    // Nothing may cross the edge, even when every place is crowded.
    const dx = Math.max(EDGE - best.box.x1, 0) + Math.min(width - EDGE - best.box.x2, 0);
    const dy = Math.max(EDGE - best.box.y1, 0) + Math.min(height - EDGE - best.box.y2, 0);
    const box = {
      x1: best.box.x1 + dx,
      y1: best.box.y1 + dy,
      x2: best.box.x2 + dx,
      y2: best.box.y2 + dy,
    };
    covered ||= best.covers > 0;
    taken.push(box);
    const nameY = box.y1 + font * 0.9;
    return {
      anchor: best.c.anchor,
      x: best.c.x + dx,
      nameY,
      stamp: best.lines.map((text, row) => ({ text, y: nameY + line * (row + 1) })),
      box,
    };
  });
  return { labels, covered };
}

/** Names on the still board: 12px where the whole flat board is 343px wide. */
export const STILL_FONT = 4.25;

/**
 * The finished flat board for a small or shared picture (Home's band, the preview image): names in
 * larger type, and no stamps or cut marks, which would be too small to read there.
 */
export function stillBoard(study: CaseStudy, hitLineWord: string) {
  const drawn = seasonBoard(study, 'horizontal');
  // In the larger type the line's name can reach a magnet just above it; it then goes below.
  const box = textBox(drawn.hitLabel, hitLineWord, STILL_FONT);
  const covered = drawn.magnets.some(({ after }) =>
    overlaps(box, {
      x1: after.x - drawn.hitRadius,
      y1: after.y - drawn.hitRadius,
      x2: after.x + drawn.hitRadius,
      y2: after.y + drawn.hitRadius,
    }),
  );
  const board: SeasonBoard = {
    ...drawn,
    hitLabel: covered ? { ...drawn.hitLabel, y: drawn.hitLine.y1 + STILL_FONT } : drawn.hitLabel,
    magnets: drawn.magnets.map((m) => ({ ...m, cut: null, cutLabel: null })),
  };
  const names = study.players.map((p) => ({
    name: shortName({ name: p.player_name }),
    stamp: '',
    hit: p.after.hit === true,
  }));
  const labels = seasonLabels(
    board,
    names,
    'horizontal',
    { hitLine: hitLineWord, cut: '' },
    STILL_FONT,
  );
  return { board, names: names.map((n) => n.name), labels };
}
