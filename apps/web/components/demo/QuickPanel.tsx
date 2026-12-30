/**
 * Who was quickest with the ball: four strikers, their figures face down. A pick turns them into a
 * race, every bar growing at the same pace, so the longest one gets there last. A percentile
 * only, never a speed.
 */
import { ordinal } from '@scoutlens/shared';
import { useEffect, useRef, type CSSProperties } from 'react';
import { cn } from '@/components/ui/cn';
import { initialsOf } from '@/components/ui/MagnetToken';
import { quicknessWords } from '@/lib/charts/standing';
import { demoStrings as S } from '@/lib/strings-demo';
import { prefersReducedMotion } from './page-elements';
import type { DemoFacts, DemoStriker } from './types';

const Q = S.quick;
/** The time a bar takes for each step of percentile: the quickest is in after about two seconds. */
const MS = 20;

export function QuickPanel({
  strikers,
  facts,
  picked,
  onPick,
  onLanded,
}: {
  strikers: readonly DemoStriker[];
  facts: DemoFacts;
  picked: number | undefined;
  onPick: (playerId: number) => void;
  /** The bars are all in, so the point can land. */
  onLanded: () => void;
}) {
  const best = strikers.reduce((a, b) => (b.percentile > a.percentile ? b : a));
  const turned = picked !== undefined;
  const took = (s: DemoStriker) =>
    ({ '--took': `${Math.round(s.percentile * MS)}ms` }) as CSSProperties;
  const done = useRef(onLanded);
  done.current = onLanded;
  useEffect(() => {
    if (!turned) return;
    const timer = setTimeout(
      () => done.current(),
      prefersReducedMotion() ? 0 : best.percentile * MS,
    );
    return () => clearTimeout(timer);
  }, [turned, best.percentile]);
  return (
    <div className="space-y-2">
      <ul aria-label={Q.group} className="space-y-2">
        {strikers.map((s, i) => {
          const mine = s.playerId === picked;
          const place = ordinal(Math.round(s.percentile));
          const said = mine ? Q.yours : turned ? '' : Q.choose;
          return (
            <li key={s.key}>
              <button
                type="button"
                data-quick={s.key}
                {...(i === 0 ? { 'data-answer': true } : {})}
                aria-pressed={mine}
                // The first answer stands.
                aria-disabled={turned}
                onClick={() => onPick(s.playerId)}
                className={cn(
                  'grid min-h-12 w-full grid-cols-[2rem_6rem_minmax(0,1fr)_3.5rem] items-center gap-2 rounded-board border-2 bg-slate-2 px-2 py-1 text-left sm:grid-cols-[2.5rem_9rem_minmax(0,1fr)_4rem] sm:gap-3 sm:px-3',
                  !turned || mine ? 'border-(--handle)' : 'border-line-strong',
                  !turned && 'hover:bg-slate',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'type-display flex size-8 items-center justify-center rounded-full text-sm text-magnet-ink shadow-magnet sm:size-10 sm:text-base',
                    turned && s === best
                      ? 'bg-magnet-yellow text-magnet-yellow-ink'
                      : 'bg-magnet-red',
                  )}
                >
                  {initialsOf(s.name)}
                </span>
                <span className="min-w-0">
                  <span className="type-display block text-base leading-tight text-chalk">
                    {s.name}
                  </span>
                  <span className="block text-sm text-chalk-2">{said}</span>
                </span>
                <span aria-hidden="true" className="flex h-3 rounded-token bg-slate">
                  {turned && (
                    <span
                      style={{ ...took(s), width: `${s.percentile}%` }}
                      className={cn(
                        'demo-race-bar origin-left rounded-token',
                        s === best ? 'bg-magnet-yellow' : 'bg-magnet-red opacity-60',
                      )}
                    />
                  )}
                </span>
                <span
                  // Read as part of the button's name, once there is a figure to read.
                  aria-hidden={!turned}
                  style={took(s)}
                  className={cn(
                    'num text-right text-base',
                    turned && 'demo-race-end',
                    turned && s === best ? 'font-bold text-chalk' : 'text-chalk-2',
                  )}
                >
                  {turned ? place : '?'}
                  {turned && <span className="sr-only"> {Q.percentile}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-chalk-2">{Q.scale}</p>
      <p role="status" className="min-h-10 text-center text-sm text-chalk">
        {turned && (
          <span className="demo-race-end block" style={took(best)}>
            {Q.verdict(
              picked === best.playerId,
              best.name,
              quicknessWords(best.percentile, Number(facts['pool']), String(facts['label'])),
              best.runs,
            )}
          </span>
        )}
      </p>
    </div>
  );
}
