/**
 * Three cards that are chosen from blind: a choice turns all of them over. The back of a card is
 * not in the page until then.
 */
import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import type { ChoiceKey } from './types';

const FACE =
  'demo-face flex flex-col gap-3 rounded-board border-2 bg-slate-2 p-1.5 text-center sm:p-3';

export interface FlipCard {
  key: ChoiceKey;
  front: ReactNode;
  back: () => ReactNode;
}

export function FlipCards({
  cards,
  chosen,
  testid,
  className,
}: {
  cards: readonly FlipCard[];
  chosen: ChoiceKey | undefined;
  /** Each card's test id is this and its letter. */
  testid: string;
  className: string;
}) {
  return (
    <ul className={cn('grid gap-2 sm:gap-3', className)}>
      {cards.map((card) => (
        <li key={card.key} data-testid={`${testid}-${card.key}`} className="demo-flip">
          <div className="demo-flip-inner" data-turned={chosen ? '' : undefined}>
            <div className={cn(FACE, 'border-line-strong')} inert={!!chosen} aria-hidden={!!chosen}>
              {card.front}
            </div>
            {chosen && (
              <div
                className={cn(
                  FACE,
                  'demo-face-back',
                  card.key === chosen ? 'border-(--handle)' : 'border-line-strong',
                )}
              >
                {card.back()}
              </div>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
