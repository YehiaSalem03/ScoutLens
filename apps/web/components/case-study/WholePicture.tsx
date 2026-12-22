/** Part four: every pick on one board, then how each method did. */
import type { CaseStudy } from '@/lib/api';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { PickBackdrop } from './PickBackdrop';
import { PickBoard } from './PickBoard';
import { pickBoardData, pickLayouts } from './pick-board-data';
import { Rates } from './Rates';
import { picksOf } from './story';

const W = caseStudyStrings.whole;

export function WholePicture({ study }: { study: CaseStudy }) {
  const picks = picksOf(study, 'scoutlens').filter((p) => p.counted).length;
  const layouts = pickLayouts(study);
  const data = pickBoardData(study, layouts);
  return (
    <section aria-labelledby="case-whole" className="space-y-8">
      <h2 id="case-whole" className="text-2xl md:text-3xl">
        {W.heading(picks)}
      </h2>
      {data.magnets.length > 0 && data.lists.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-xl font-semibold text-chalk">{W.board}</h3>
          <p className="max-w-prose text-base text-chalk-2">{W.boardNote}</p>
          <PickBoard data={data}>
            <PickBackdrop layouts={layouts} />
          </PickBoard>
        </div>
      )}
      <Rates study={study} />
    </section>
  );
}
