/**
 * The whole page, finished and still, in reading order. The first two parts share one night scene
 * (the reveal plays on the board inside it); the rest sits on the page surface.
 */
import type { CaseStudy } from '@/lib/api';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { Method } from './Method';
import { PlayerCards } from './PlayerCards';
import { Question } from './Question';
import { SeasonBoard, SeasonResults } from './SeasonBoard';
import { WholePicture } from './WholePicture';
import { Wrong } from './Wrong';

export function CaseStudyView({ study }: { study: CaseStudy }) {
  return (
    <div data-part="case-study">
      <div className="hero-night -mx-4 -mt-6 px-4 pb-10 md:-mx-6 md:px-6">
        <div className="mx-auto max-w-6xl space-y-10">
          <Question study={study} />
          <section aria-labelledby="case-players" className="space-y-4">
            <h2 id="case-players" className="text-2xl md:text-3xl">
              {caseStudyStrings.board.heading(study.players.length)}
            </h2>
            {/* The board and the cards share one wrapper, so the board can be pinned under them. */}
            <div data-part="stage" className="space-y-6">
              <SeasonBoard study={study} />
              <PlayerCards study={study} />
            </div>
            <SeasonResults study={study} />
          </section>
        </div>
      </div>
      <div className="mx-auto max-w-6xl space-y-16 pt-12">
        <WholePicture study={study} />
        <Wrong study={study} />
        <Method study={study} />
      </div>
    </div>
  );
}
