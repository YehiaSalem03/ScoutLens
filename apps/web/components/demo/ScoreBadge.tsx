/** The quiz's score beside the card's buttons: it bumps as points land, and says them once. */
import { useEffect, useRef, useState } from 'react';
import { demoStrings as S } from '@/lib/strings-demo';

/** How long the points just won stay up. */
const SHOWN_MS = 1800;

export function ScoreBadge({ score }: { score: number }) {
  const before = useRef(score);
  const [added, setAdded] = useState(0);
  useEffect(() => {
    const won = score - before.current;
    before.current = score;
    if (won <= 0) return;
    setAdded(won);
    const timer = setTimeout(() => setAdded(0), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [score]);
  return (
    <span className="relative flex items-center">
      <span
        key={score}
        data-testid="score"
        className={`num type-display rounded-full border-2 border-line-strong px-2.5 py-0.5 text-sm whitespace-nowrap text-chalk ${added ? 'demo-bump' : ''}`}
      >
        {S.score.chip(score)}
      </span>
      {added > 0 && (
        <span
          aria-hidden="true"
          className="demo-plus num type-display absolute inset-x-0 bottom-full mx-auto w-fit rounded-full bg-magnet-yellow px-1.5 text-sm text-magnet-yellow-ink"
        >
          {S.score.plus(added)}
        </span>
      )}
      <span role="status" className="sr-only">
        {added > 0 ? S.score.said(added, score) : ''}
      </span>
    </span>
  );
}
