/** Part four: every pick on one board, then how each method did, then the list added later. */
import { Badge } from '@/components/ui/Badge';
import type { CaseStudy } from '@/lib/api';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { PickBackdrop } from './PickBackdrop';
import { PickBoard } from './PickBoard';
import { pickBoardData, pickLayouts } from './pick-board-data';
import { Rates } from './Rates';
import { COMBINED_ANCHOR, combinedRecord, headToHead } from './story';

const W = caseStudyStrings.whole;
const C = caseStudyStrings.combined;

function Combined({ record }: { record: NonNullable<ReturnType<typeof combinedRecord>> }) {
  return (
    <section
      aria-labelledby="case-combined"
      data-part="combined"
      className="space-y-3 border-t-2 border-line pt-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 id="case-combined" className="text-lg font-semibold text-chalk">
          {C.heading}
        </h3>
        <Badge>{caseStudyStrings.addedLater}</Badge>
      </div>
      <p className="max-w-prose text-lg text-chalk">
        {C.lead(record.names, record.hits, record.including, record.random)}
      </p>
      <ul className="max-w-prose list-disc space-y-1 pl-5 text-base text-chalk-2">
        {C.limits(record).map((limit) => (
          <li key={limit}>{limit}</li>
        ))}
      </ul>
    </section>
  );
}

export function WholePicture({ study }: { study: CaseStudy }) {
  const { picks, hits, theirHits, shared } = headToHead(study);
  const layouts = pickLayouts(study);
  const data = pickBoardData(study, layouts);
  const combined = combinedRecord(study);
  return (
    <section aria-labelledby="case-whole" className="space-y-8">
      <div className="space-y-3">
        <h2 id="case-whole" className="text-2xl md:text-3xl">
          {W.heading(picks)}
        </h2>
        <p data-part="lead" className="max-w-3xl text-lg text-chalk md:text-2xl">
          {W.lead(hits, picks, theirHits, shared)}
        </p>
      </div>
      {data.magnets.length > 0 && data.lists.length > 0 && (
        <div id={COMBINED_ANCHOR} className="space-y-3">
          <h3 className="text-lg font-semibold text-chalk">{W.board}</h3>
          <p className="max-w-prose text-base text-chalk-2">{W.boardNote}</p>
          <PickBoard data={data}>
            <PickBackdrop layouts={layouts} />
          </PickBoard>
        </div>
      )}
      <Rates study={study} />
      {combined && <Combined record={combined} />}
    </section>
  );
}
