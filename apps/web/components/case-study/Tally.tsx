/**
 * The hero's tally: one row of dots a list, a filled dot for each pick who had a strong second
 * half. Server only.
 *
 * Design position: the figures are real text and the dots only picture them. The dots share one row
 * at any width, so the lengths can be compared by eye. The combined list is never shown without
 * the tag saying it was added later.
 */
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/components/ui/cn';
import type { CaseStudy } from '@/lib/api';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { tally, type TallyRule } from './story';

const S = caseStudyStrings;

/** Red is ScoutLens and blue the comparison, as on the pick board. */
const FILL: Record<TallyRule, string> = {
  combined: 'bg-magnet-yellow',
  scoutlens: 'bg-magnet-red',
  goals_assists: 'bg-magnet-blue',
  random: 'bg-magnet-neutral',
};

export function Tally({ study }: { study: CaseStudy }) {
  const { picks, rows } = tally(study);
  if (picks < 1 || rows.length === 0) return null;
  return (
    <div data-part="tally" className="space-y-2">
      <p id="case-tally" className="text-sm text-chalk-2">
        {S.story.tallyCaption(picks)}
      </p>
      <ul aria-labelledby="case-tally" className="space-y-3">
        {rows.map(({ rule, hits }) => (
          <li key={rule} data-rule={rule} className="space-y-1">
            <p className="flex flex-wrap items-center gap-x-2 text-base text-chalk">
              <span className="font-semibold">{S.story.tallyRows[rule]}</span>
              <span>
                {rule === 'random'
                  ? S.story.tallyAbout(hits, picks)
                  : S.story.tallyFigure(hits, picks)}
              </span>
              {rule === 'combined' && <Badge>{S.addedLater}</Badge>}
            </p>
            <span
              aria-hidden="true"
              className="grid gap-0.5"
              style={{ gridTemplateColumns: `repeat(${picks}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: picks }, (_, i) => {
                const filled = i < Math.round(hits);
                return (
                  <span
                    key={i}
                    data-dot={filled ? 'hit' : 'none'}
                    className={cn(
                      'aspect-square rounded-full',
                      filled ? FILL[rule] : 'border border-line-strong',
                    )}
                  />
                );
              })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
