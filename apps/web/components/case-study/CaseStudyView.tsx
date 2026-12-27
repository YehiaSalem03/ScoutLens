/**
 * The whole page, finished and still, in reading order. The parts down to the named players share
 * one night scene (the reveal plays on the board inside it); the rest sits on the page surface.
 */
import type { CaseStudy } from '@/lib/api';
import { answerText, caseStudyStrings } from '@/lib/strings-case-study';
import { Finds } from './Finds';
import { Method } from './Method';
import { dayLabel } from './format';
import { PlayerCards } from './PlayerCards';
import { Question } from './Question';
import { SeasonBoard, SeasonResults } from './SeasonBoard';
import { Steps } from './Steps';
import { finds, landingOrder, shortAnswer } from './story';
import { WholePicture } from './WholePicture';
import { Wrong } from './Wrong';

const S = caseStudyStrings;

/**
 * The heading over the board. When the hero led with the finds, the question and its answer are
 * asked here; otherwise the hero has already asked them.
 */
function PlayersHeading({ study }: { study: CaseStudy }) {
  if (finds(study).length === 0)
    return (
      <h2 id="case-players" className="text-2xl md:text-3xl">
        {S.board.heading(study.players.length)}
      </h2>
    );
  const { matches, freeze_date } = study;
  return (
    <div data-part="asked" className="max-w-prose space-y-3">
      <h2 id="case-players" className="text-2xl md:text-3xl">
        {S.title}
      </h2>
      <p className="text-lg leading-snug text-chalk">
        {study.players.length > 0 &&
          `${S.story.asked(landingOrder(study.players).map((p) => p.player_name))} `}
        {S.question(dayLabel(freeze_date), matches.before, matches.after)}
      </p>
      <p className="text-lg font-semibold leading-snug text-chalk md:text-2xl">
        {answerText(shortAnswer(study))}
      </p>
    </div>
  );
}

export function CaseStudyView({ study }: { study: CaseStudy }) {
  return (
    <div data-part="case-study">
      <div className="hero-night -mx-4 -mt-6 px-4 pb-10 md:-mx-6 md:px-6">
        <div className="mx-auto max-w-6xl space-y-10">
          <Question study={study} />
          <Finds study={study} />
          <Steps study={study} />
          <section aria-labelledby="case-players" className="space-y-4">
            <PlayersHeading study={study} />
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
