/**
 * When the season turned: the visitor picks one of three five-match spells, then the whole season
 * shows, five matches at a time, with the points and goals conceded of each.
 */
import { cn } from '@/components/ui/cn';
import { demoStrings as S } from '@/lib/strings-demo';
import { turn } from './HeadToHead';
import type { DemoFacts, DemoRun } from './types';

const R = S.spell;
/** The most a five-match spell can bring. */
const FULL = 15;

export function SpellPanel({
  run,
  facts,
  picked,
  onPick,
}: {
  run: DemoRun;
  facts: DemoFacts;
  picked: number | undefined;
  onPick: (from: number) => void;
}) {
  const turned = picked !== undefined;
  return (
    <div className="space-y-2">
      <div role="group" aria-label={R.group} className="grid grid-cols-3 gap-2">
        {run.choices.map((c, i) => {
          const mine = c.from === picked;
          return (
            <button
              key={c.from}
              type="button"
              data-spell={c.from}
              {...(i === 0 ? { 'data-answer': true } : {})}
              aria-pressed={mine}
              // The first answer stands.
              aria-disabled={turned}
              onClick={() => onPick(c.from)}
              className={cn(
                'flex min-h-11 min-w-0 flex-col items-center justify-center rounded-board border-2 bg-slate-2 px-1 py-2 text-center',
                !turned || mine ? 'border-(--handle)' : 'border-line-strong',
                !turned && 'hover:bg-slate',
              )}
            >
              <span className="type-display text-base leading-tight text-chalk">
                {R.choice(c.from)}
              </span>
              <span className="text-sm text-chalk-2">{c.months}</span>
            </button>
          );
        })}
      </div>
      {turned && (
        <ul aria-label={R.season} className="space-y-1">
          {run.spells.map((s, i) => {
            const best = s.from === run.best;
            return (
              <li
                key={s.from}
                data-testid="spell-row"
                aria-label={R.row(s.from, s.to, s.points, s.conceded)}
                className={cn(
                  'grid grid-cols-[3rem_minmax(0,1fr)_5rem_4rem] items-center gap-2 text-sm sm:grid-cols-[4rem_minmax(0,1fr)_6rem_5rem]',
                  best ? 'font-bold text-chalk' : 'text-chalk-2',
                )}
              >
                <span aria-hidden="true" className="num">
                  {R.matches(s.from, s.to)}
                </span>
                <span aria-hidden="true" className="flex h-3 rounded-token bg-slate-2">
                  <span
                    style={{ ...turn(i), width: `${(s.points / FULL) * 100}%` }}
                    className={cn(
                      'demo-duel-bar origin-left rounded-token',
                      best ? 'bg-magnet-yellow' : 'bg-magnet-blue opacity-60',
                    )}
                  />
                </span>
                <span aria-hidden="true" style={turn(i)} className="demo-duel-late num text-right">
                  {R.points(s.points)}
                </span>
                <span aria-hidden="true" style={turn(i)} className="demo-duel-late num text-right">
                  {R.conceded(s.conceded)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p role="status" className="min-h-10 text-center text-sm text-chalk">
        {turned && (
          <span className="demo-duel-late block" style={turn(run.spells.length)}>
            {R.verdict(picked === run.best, facts)}
          </span>
        )}
      </p>
    </div>
  );
}
