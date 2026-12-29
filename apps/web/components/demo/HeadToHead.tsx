/**
 * Two sides facing each other over one match: the visitor makes a call, then their figures fill in
 * row by row and one of them settles it. Two men on the day they met, or two teams. The same rows
 * whoever they are.
 */
import type { CSSProperties } from 'react';
import { cn } from '@/components/ui/cn';
import { initialsOf } from '@/components/ui/MagnetToken';
import { demoStrings as S } from '@/lib/strings-demo';
import {
  DUEL_FIGURES,
  type DemoStop,
  type DuelFigure,
  type DuelSide,
  type DuelTeam,
  type Dueller,
  type TeamFigure,
} from './types';

const M = S.met;
/** Minutes apart from which the two played clearly different matches. */
const LONGER = 15;

/** When a row, or what follows the last one, comes in. */
export const turn = (row: number) => ({ '--row': row }) as CSSProperties;

type Both<T> = Record<DuelSide, T>;

interface DuelRow {
  key: string;
  label: string;
  values: Both<number>;
  written: Both<string>;
  /** Each bar's length, in per cent. */
  lengths: Both<number>;
}

/** What a head to head shows. The side called `pick` stands on the left. */
export interface DuelView {
  group: string;
  figures: string;
  choose: string;
  call: string;
  sides: Both<{ name: string; lines?: readonly [string, string] }>;
  rows: readonly DuelRow[];
  verdict: (called: DuelSide) => string;
}

/** A bar against the scale's top where there is one, else against the higher of the two. */
function row(
  key: string,
  label: string,
  values: Both<number>,
  write: (value: number) => string,
  top = Math.max(values.pick, values.target),
): DuelRow {
  const length = (value: number) => (top > 0 ? (value / top) * 100 : 0);
  return {
    key,
    label,
    values,
    written: { pick: write(values.pick), target: write(values.target) },
    lengths: { pick: length(values.pick), target: length(values.target) },
  };
}

const rating = (value: number) => value.toFixed(2);
const percent = (value: number) => `${value}%`;

const MAN: Partial<Record<DuelFigure, { write: (v: number) => string; top: number }>> = {
  rating: { write: rating, top: 10 },
  passPct: { write: percent, top: 100 },
};

function ratingVerdict(duel: Both<Dueller>, called: DuelSide): string {
  const { pick, target } = duel;
  const [a, b] = [rating(pick.figures.rating), rating(target.figures.rating)];
  const better: DuelSide = pick.figures.rating > target.figures.rating ? 'pick' : 'target';
  const settled =
    a === b
      ? M.level(a)
      : M.verdict(
          called === better,
          duel[better].name,
          better === 'pick' ? a : b,
          better === 'pick' ? b : a,
        );
  if (Math.abs(pick.minutes - target.minutes) < LONGER) return settled;
  const [more, fewer] = pick.minutes > target.minutes ? [pick, target] : [target, pick];
  return `${settled} ${M.longer(more.name, more.minutes, fewer.minutes)}`;
}

/** The day two men met: the match rating settles who had the better game. */
export function menDuel(duel: Both<Dueller>): DuelView {
  const man = ({ name, team, minutes }: Dueller) => ({
    name,
    lines: [team, M.minutes(minutes)] as const,
  });
  return {
    group: M.group,
    figures: M.figures,
    choose: M.choose,
    call: M.call,
    sides: { pick: man(duel.pick), target: man(duel.target) },
    rows: DUEL_FIGURES.map((figure) =>
      row(
        figure,
        M.rows[figure],
        { pick: duel.pick.figures[figure], target: duel.target.figures[figure] },
        MAN[figure]?.write ?? String,
        MAN[figure]?.top,
      ),
    ),
    verdict: (called) => ratingVerdict(duel, called),
  };
}

const H = S.how;

/** The rows of a match unless a stop asks for others. */
const MATCH_ROWS: readonly TeamFigure[] = [
  'possession',
  'shots',
  'xg',
  'corners',
  'passPct',
  'defensive',
];

const TEAM: Partial<Record<TeamFigure, { write: (v: number) => string; top?: number }>> = {
  possession: { write: percent, top: 100 },
  xg: { write: rating },
  passPct: { write: percent, top: 100 },
};

function chancesVerdict(duel: Both<DuelTeam>, called: DuelSide): string {
  const better: DuelSide = duel.pick.figures.xg >= duel.target.figures.xg ? 'pick' : 'target';
  const best = duel[better];
  const other = duel[better === 'pick' ? 'target' : 'pick'];
  const say = best.figures.xg >= 2 * other.figures.xg ? H.verdict : H.closer;
  const settled = say(
    called === better,
    best.name,
    rating(best.figures.xg),
    rating(other.figures.xg),
  );
  const short = [duel.pick, duel.target].filter((side) => side.reds > 0);
  return [settled, ...short.map((side) => H.tenMen(side.name))].join(' ');
}

/** One match, team against team: expected goals settle who had the better chances. */
export function teamDuel(duel: Both<DuelTeam>, rows = MATCH_ROWS): DuelView {
  return {
    group: H.group,
    figures: H.figures,
    choose: H.choose,
    call: H.call,
    sides: { pick: { name: duel.pick.name }, target: { name: duel.target.name } },
    rows: rows.map((figure) =>
      row(
        figure,
        H.rows[figure],
        { pick: duel.pick.figures[figure], target: duel.target.figures[figure] },
        TEAM[figure]?.write ?? String,
        TEAM[figure]?.top,
      ),
    ),
    verdict: (called) => chancesVerdict(duel, called),
  };
}

function Side({
  side,
  view,
  called,
  onCall,
}: {
  side: DuelSide;
  view: DuelView;
  called: DuelSide | undefined;
  onCall: (side: DuelSide) => void;
}) {
  const left = side === 'pick';
  const { name, lines } = view.sides[side];
  return (
    <button
      type="button"
      data-call={side}
      {...(left ? { 'data-answer': true } : {})}
      aria-pressed={called === side}
      // The first answer stands.
      aria-disabled={called !== undefined}
      onClick={() => onCall(side)}
      className={cn(
        'flex min-h-11 min-w-0 items-center gap-2 rounded-board border-2 bg-slate-2 p-2 sm:gap-3 sm:px-3',
        left ? 'text-left' : 'flex-row-reverse text-right',
        // Until one is pressed both are lit, as what there is to press.
        called === undefined || called === side ? 'border-(--handle)' : 'border-line-strong',
        called === undefined && 'hover:bg-slate',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'type-display flex size-8 shrink-0 items-center justify-center rounded-full text-sm text-magnet-ink shadow-magnet max-[23.99rem]:size-6 sm:size-10 sm:text-base',
          left ? 'bg-magnet-red' : 'bg-magnet-blue',
        )}
      >
        {initialsOf(name)}
      </span>
      <span className="min-w-0 flex-1">
        {/* A team's name has a word too long for half a phone at the full size. */}
        <span
          className={cn(
            'type-display block text-base leading-tight text-chalk',
            !lines && 'max-sm:text-sm',
          )}
        >
          {name}
        </span>
        {lines && (
          <span className="block text-sm text-chalk-2">
            {lines[0]}
            <span className="max-sm:hidden"> · </span>
            <span className="whitespace-nowrap max-sm:block">{lines[1]}</span>
          </span>
        )}
        {(called === undefined || called === side) && (
          <span className="block text-sm font-bold text-chalk">
            {called ? view.call : view.choose}
          </span>
        )}
      </span>
    </button>
  );
}

export function HeadToHead({
  facts,
  view,
  called,
  onCall,
}: {
  facts: DemoStop['facts'];
  view: DuelView;
  called: DuelSide | undefined;
  onCall: (side: DuelSide) => void;
}) {
  return (
    <div className="space-y-2 sm:space-y-3">
      <div className="text-center">
        <p className="text-sm text-chalk-2">{facts['date']}</p>
        <p className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 text-base font-semibold text-chalk">
          <span className="text-right">{facts['home']}</span>
          <span className="type-display num text-2xl">
            {facts['homeScore']}-{facts['awayScore']}
          </span>
          <span className="text-left">{facts['away']}</span>
        </p>
      </div>
      <div role="group" aria-label={view.group} className="grid grid-cols-2 gap-2 sm:gap-3">
        <Side side="pick" view={view} called={called} onCall={onCall} />
        <Side side="target" view={view} called={called} onCall={onCall} />
      </div>
      <ul aria-label={view.figures} className="space-y-1 sm:space-y-2">
        {view.rows.map((r, i) => (
          <Row key={r.key} row={r} at={i} view={view} shown={called !== undefined} />
        ))}
      </ul>
      {/* Read out once, when the call is made; on screen it follows the last row. */}
      <p role="status" className="min-h-12 text-center text-sm text-chalk sm:min-h-10">
        {called && (
          <span className="demo-duel-late block" style={turn(view.rows.length)}>
            {view.verdict(called)}
          </span>
        )}
      </p>
    </div>
  );
}

/** One figure: both numbers, and a bar for each growing out from the label between them. */
function Row({
  row: { label, values, written, lengths },
  at,
  view,
  shown,
}: {
  row: DuelRow;
  at: number;
  view: DuelView;
  shown: boolean;
}) {
  const { pick, target } = view.sides;
  const number = (side: DuelSide, other: DuelSide, place: string) => (
    <span
      aria-hidden="true"
      style={turn(at)}
      className={cn(
        'demo-duel-late num row-start-1 text-base',
        place,
        values[side] > values[other] ? 'font-bold text-chalk' : 'text-chalk-2',
      )}
    >
      {shown ? written[side] : ''}
    </span>
  );
  const bar = (side: DuelSide, other: DuelSide, colour: string, place: string) => (
    <span
      aria-hidden="true"
      className={cn('row-start-2 flex h-2 rounded-token bg-slate-2 sm:row-start-1 sm:h-2.5', place)}
    >
      {shown && (
        <span
          style={{ ...turn(at), width: `${lengths[side]}%` }}
          // The better one bright, the other quiet; its number is bold as well.
          className={cn(
            'demo-duel-bar rounded-token',
            colour,
            values[side] < values[other] && 'opacity-35',
            place.includes('origin-right') ? 'origin-right' : 'origin-left',
          )}
        />
      )}
    </span>
  );
  return (
    <li
      data-testid="duel-row"
      aria-label={
        shown ? M.row(label, pick.name, written.pick, target.name, written.target) : label
      }
      className="grid grid-cols-[3rem_minmax(0,1fr)_minmax(0,1fr)_3rem] items-center gap-x-2 sm:grid-cols-[3rem_minmax(0,1fr)_13rem_minmax(0,1fr)_3rem]"
    >
      {number('pick', 'target', 'col-start-1')}
      {bar(
        'pick',
        'target',
        'bg-magnet-red',
        'col-span-2 col-start-1 origin-right justify-end sm:col-span-1 sm:col-start-2',
      )}
      <span
        aria-hidden="true"
        className="col-span-2 col-start-2 row-start-1 text-center text-sm text-chalk-2 sm:col-span-1 sm:col-start-3"
      >
        {label}
      </span>
      {bar(
        'target',
        'pick',
        'bg-magnet-blue',
        'col-span-2 col-start-3 origin-left sm:col-span-1 sm:col-start-4',
      )}
      {number('target', 'pick', 'col-start-4 text-right sm:col-start-5')}
    </li>
  );
}
