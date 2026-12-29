/**
 * Skill or luck: two magnets and no right answer yet. The vote can be changed, and full time
 * argues both sides.
 */
import { cn } from '@/components/ui/cn';
import { demoStrings as S } from '@/lib/strings-demo';
import { SIDES, type ChoiceKey } from './types';

export function VotePanel({
  voted,
  onVote,
}: {
  voted: ChoiceKey | undefined;
  onVote: (key: ChoiceKey) => void;
}) {
  return (
    <div role="group" aria-label={S.vote.group} className="grid grid-cols-2 gap-2 sm:gap-3">
      {SIDES.map(({ key, id }, i) => {
        const on = key === voted;
        return (
          <button
            key={key}
            type="button"
            data-vote={id}
            {...(i === 0 ? { 'data-answer': true } : {})}
            aria-pressed={on}
            onClick={() => onVote(key)}
            className={cn(
              'flex min-h-11 flex-col items-center gap-2 rounded-board border-2 bg-slate-2 p-4 hover:bg-slate',
              // Until one is pressed both are lit, as what there is to press.
              !voted || on ? 'border-(--handle)' : 'border-line-strong',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'size-12 rounded-full shadow-magnet',
                i === 0 ? 'bg-magnet-red' : 'bg-magnet-blue',
                voted && !on && 'opacity-35',
              )}
            />
            <span className="type-display text-2xl leading-none text-chalk">
              {S.sides[id].name}
            </span>
            <span className="min-h-5 text-sm font-bold text-chalk">{on ? S.vote.yours : ''}</span>
          </button>
        );
      })}
    </div>
  );
}
