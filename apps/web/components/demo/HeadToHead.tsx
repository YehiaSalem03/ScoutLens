/**
 * The day the two met: the visitor says who had the better game, then their figures from that match
 * fill in row by row and the match rating settles it. The same rows for every pick.
 */
import type { CSSProperties } from 'react';
import { cn } from '@/components/ui/cn';
import { initialsOf } from '@/components/ui/MagnetToken';
import { demoStrings as S } from '@/lib/strings-demo';
import { DUEL_FIGURES, type DemoStop, type DuelFigure, type DuelSide, type Dueller } from './types';

const M = S.met;
/** Minutes apart from which the two played clearly different matches. */
const LONGER = 15;

const written = (figure: DuelFigure, value: number) =>
  figure === 'rating' ? value.toFixed(2) : figure === 'passPct' ? `${value}%` : String(value);

/** A bar's length in per cent: against the scale's top where there is one, else the higher of two. */
function length(figure: DuelFigure, value: number, other: number): number {
  const top = figure === 'rating' ? 10 : figure === 'passPct' ? 100 : Math.max(value, other);
  return top > 0 ? (value / top) * 100 : 0;
}

/** When a row, or what follows the last one, comes in. */
const turn = (row: number) => ({ '--row': row }) as CSSProperties;

function Player({
  side,
  dueller,
  called,
  onCall,
}: {
  side: DuelSide;
  dueller: Dueller;
  called: DuelSide | undefined;
  onCall: (side: DuelSide) => void;
}) {
  const left = side === 'pick';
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
          'type-display flex size-8 shrink-0 items-center justify-center rounded-full text-sm text-magnet-ink shadow-magnet sm:size-10 sm:text-base',
          left ? 'bg-magnet-red' : 'bg-magnet-blue',
        )}
      >
        {initialsOf(dueller.name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="type-display block text-base leading-tight text-chalk">
          {dueller.name}
        </span>
        <span className="block text-sm text-chalk-2">
          {dueller.team}
          <span className="max-sm:hidden"> · </span>
          <span className="whitespace-nowrap max-sm:block">{M.minutes(dueller.minutes)}</span>
        </span>
        {(called === undefined || called === side) && (
          <span className="block text-sm font-bold text-chalk">{called ? M.call : M.choose}</span>
        )}
      </span>
    </button>
  );
}

function verdict(duel: Record<DuelSide, Dueller>, called: DuelSide): string {
  const { pick, target } = duel;
  const [a, b] = [pick.figures.rating.toFixed(2), target.figures.rating.toFixed(2)];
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

export function HeadToHead({
  facts,
  duel,
  called,
  onCall,
}: {
  facts: DemoStop['facts'];
  duel: Record<DuelSide, Dueller>;
  called: DuelSide | undefined;
  onCall: (side: DuelSide) => void;
}) {
  const { pick, target } = duel;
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
      <div role="group" aria-label={M.group} className="grid grid-cols-2 gap-2 sm:gap-3">
        <Player side="pick" dueller={pick} called={called} onCall={onCall} />
        <Player side="target" dueller={target} called={called} onCall={onCall} />
      </div>
      <ul aria-label={M.figures} className="space-y-1 sm:space-y-2">
        {DUEL_FIGURES.map((figure, row) => (
          <Row key={figure} figure={figure} row={row} duel={duel} shown={called !== undefined} />
        ))}
      </ul>
      {/* Read out once, when the call is made; on screen it follows the last row. */}
      <p role="status" className="min-h-12 text-center text-sm text-chalk sm:min-h-10">
        {called && (
          <span className="demo-duel-late block" style={turn(DUEL_FIGURES.length)}>
            {verdict(duel, called)}
          </span>
        )}
      </p>
    </div>
  );
}

/** One figure: both numbers, and a bar for each growing out from the label between them. */
function Row({
  figure,
  row,
  duel,
  shown,
}: {
  figure: DuelFigure;
  row: number;
  duel: Record<DuelSide, Dueller>;
  shown: boolean;
}) {
  const { pick, target } = duel;
  const [a, b] = [pick.figures[figure], target.figures[figure]];
  const label = M.rows[figure];
  const number = (value: number, other: number, place: string) => (
    <span
      aria-hidden="true"
      style={turn(row)}
      className={cn(
        'demo-duel-late num row-start-1 text-base',
        place,
        value > other ? 'font-bold text-chalk' : 'text-chalk-2',
      )}
    >
      {shown ? written(figure, value) : ''}
    </span>
  );
  const bar = (value: number, other: number, colour: string, place: string) => (
    <span
      aria-hidden="true"
      className={cn('row-start-2 flex h-2 rounded-token bg-slate-2 sm:row-start-1 sm:h-2.5', place)}
    >
      {shown && (
        <span
          style={{ ...turn(row), width: `${length(figure, value, other)}%` }}
          // The better one bright, the other quiet; its number is bold as well.
          className={cn(
            'demo-duel-bar rounded-token',
            colour,
            value < other && 'opacity-35',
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
        shown ? M.row(label, pick.name, written(figure, a), target.name, written(figure, b)) : label
      }
      className="grid grid-cols-[3rem_minmax(0,1fr)_minmax(0,1fr)_3rem] items-center gap-x-2 sm:grid-cols-[3rem_minmax(0,1fr)_13rem_minmax(0,1fr)_3rem]"
    >
      {number(a, b, 'col-start-1')}
      {bar(
        a,
        b,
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
        b,
        a,
        'bg-magnet-blue',
        'col-span-2 col-start-3 origin-left sm:col-span-1 sm:col-start-4',
      )}
      {number(b, a, 'col-start-4 text-right sm:col-start-5')}
    </li>
  );
}
