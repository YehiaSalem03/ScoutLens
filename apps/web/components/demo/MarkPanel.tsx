/**
 * Who to mark: three magnets, and once one is chosen what each of them does for his side fills in
 * row by row. There is no wrong answer, and the choice can be changed.
 */
import { cn } from '@/components/ui/cn';
import { initialsOf } from '@/components/ui/MagnetToken';
import { demoStrings as S } from '@/lib/strings-demo';
import { turn } from './HeadToHead';
import { MARK_FIGURES, type ChoiceKey, type DemoMark, type MarkFigure } from './types';

const M = S.mark;

/** Out of a hundred where the figure is, else against the highest of the three. */
function top(figure: MarkFigure, marks: readonly DemoMark[]): number {
  if (figure === 'speed' || figure === 'share') return 100;
  return Math.max(...marks.map((m) => m.figures[figure]));
}

export function MarkPanel({
  marks,
  chosen,
  onMark,
}: {
  marks: readonly DemoMark[];
  chosen: ChoiceKey | undefined;
  onMark: (key: ChoiceKey) => void;
}) {
  const man = marks.find((m) => m.key === chosen);
  // On a phone the label takes a line of its own above the three.
  const columns =
    'grid grid-cols-3 gap-x-2 sm:grid-cols-[11rem_repeat(3,minmax(0,1fr))] sm:gap-x-3';
  return (
    <div className="space-y-2 sm:space-y-3">
      <div role="group" aria-label={M.group} className={columns}>
        <span className="max-sm:hidden" />
        {marks.map((m, i) => {
          const on = m.key === chosen;
          return (
            <button
              key={m.key}
              type="button"
              data-mark={m.key}
              {...(i === 0 ? { 'data-answer': true } : {})}
              aria-pressed={on}
              onClick={() => onMark(m.key)}
              className={cn(
                'flex min-h-11 min-w-0 flex-col items-center gap-1 rounded-board border-2 bg-slate-2 p-2 text-center hover:bg-slate',
                // Until one is pressed all are lit, as what there is to press.
                !chosen || on ? 'border-(--handle)' : 'border-line-strong',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'type-display flex size-10 items-center justify-center rounded-full text-base text-magnet-ink shadow-magnet',
                  on ? 'bg-magnet-red' : 'bg-magnet-neutral',
                )}
              >
                {initialsOf(m.name)}
              </span>
              <span className="type-display text-base leading-tight text-chalk">{m.name}</span>
              <span className="text-sm font-bold text-chalk">{on ? M.chosen : M.choose}</span>
            </button>
          );
        })}
      </div>
      <ul aria-label={M.figures} className="space-y-1 sm:space-y-2">
        {MARK_FIGURES.map((figure, row) => {
          const most = top(figure, marks);
          const best = Math.max(...marks.map((m) => m.figures[figure]));
          return (
            <li
              key={figure}
              data-testid="mark-row"
              aria-label={
                chosen
                  ? M.row(
                      M.rows[figure],
                      marks.map((m) => `${m.name} ${M.written(figure, m.figures[figure])}`),
                    )
                  : M.rows[figure]
              }
              className={cn(columns, 'items-center')}
            >
              <span
                aria-hidden="true"
                className="col-span-3 text-center text-sm text-chalk-2 sm:col-span-1 sm:text-left"
              >
                {M.rows[figure]}
              </span>
              {marks.map((m) => (
                <span key={m.key} aria-hidden="true" className="flex items-center gap-2">
                  <span
                    style={turn(row)}
                    className={cn(
                      'demo-duel-late num w-10 shrink-0 text-right text-base',
                      m.figures[figure] === best ? 'font-bold text-chalk' : 'text-chalk-2',
                    )}
                  >
                    {chosen ? M.written(figure, m.figures[figure]) : ''}
                  </span>
                  <span className="flex h-2 min-w-0 flex-1 rounded-token bg-slate-2 sm:h-2.5">
                    {chosen && (
                      <span
                        style={{
                          ...turn(row),
                          width: `${most > 0 ? (m.figures[figure] / most) * 100 : 0}%`,
                        }}
                        className={cn(
                          'demo-duel-bar origin-left rounded-token',
                          m.key === chosen ? 'bg-magnet-red' : 'bg-magnet-neutral',
                          m.figures[figure] !== best && 'opacity-50',
                        )}
                      />
                    )}
                  </span>
                </span>
              ))}
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-chalk-2">{M.scale}</p>
      <p role="status" className="min-h-10 text-center text-sm text-chalk">
        {man ? M.verdict(man.name, M.claim(man)) : ''}
      </p>
    </div>
  );
}
