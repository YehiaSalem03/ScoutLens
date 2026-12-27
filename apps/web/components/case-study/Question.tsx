/**
 * Part one: what the page found, or the question when it found nobody, all in the first HTML. No
 * entrance animation, so the heading and the answer are painted at once.
 *
 * Design position: with finds, the headline leads and the official result stays in the same first
 * screen; the backdrop is left out, since its halfway line would run through the tally. Without
 * finds the question, its date and the short answer stand alone.
 */
import { StatsBombLogo } from '@/components/layout/StatsBombLogo';
import { Badge } from '@/components/ui/Badge';
import type { CaseStudy } from '@/lib/api';
import { answerText, caseStudyStrings } from '@/lib/strings-case-study';
import { dayLabel } from './format';
import {
  COMBINED_ANCHOR,
  featuredFinds,
  finds,
  officialRecord,
  shortAnswer,
  together,
  type Find,
} from './story';
import { Tally } from './Tally';

const S = caseStudyStrings;
const HEADER = 'space-y-5 pt-8 md:pt-14';
const HEADLINE = 'text-3xl leading-tight tracking-tight md:text-5xl';
const LINK = 'inline-flex min-h-11 items-center text-chalk underline underline-offset-4';

function Attribution() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-chalk-2">
      <StatsBombLogo />
      <p>{S.attribution}</p>
    </div>
  );
}

function Found({ study, found }: { study: CaseStudy; found: Find[] }) {
  const pair = together(study);
  const names = featuredFinds(found).map((f) => f.pick.player_name);
  return (
    <header data-part="question" data-tour="case" className={HEADER}>
      <div className="space-y-6 lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-center lg:gap-10 lg:space-y-0">
        <div className="space-y-5">
          <h1 className={HEADLINE}>{S.story.headline(found.length)}</h1>
          <p data-part="featured" className="max-w-prose text-lg leading-snug text-chalk">
            {S.story.featured(dayLabel(study.freeze_date), names, study.hit_percentile)}
          </p>
          {pair && (
            <div data-part="together">
              <p className="max-w-prose text-lg font-semibold leading-snug text-chalk md:text-2xl">
                {S.story.together(pair.hits, pair.names, pair.including)}
              </p>
              <div className="flex flex-wrap items-center gap-x-3">
                <Badge>{S.addedLater}</Badge>
                <a href={`#${COMBINED_ANCHOR}`} className={LINK}>
                  {S.story.seeCombined}
                </a>
              </div>
            </div>
          )}
        </div>
        <Tally study={study} />
      </div>
      <div data-part="answer" className="border-t-2 border-line pt-4">
        <p className="max-w-3xl text-lg leading-snug text-chalk">
          {S.story.official(officialRecord(study))}
        </p>
        {study.players.length > 0 && (
          <a href="#case-players" className={LINK}>
            {S.story.seePlayers(study.players.length)}
          </a>
        )}
      </div>
      <Attribution />
    </header>
  );
}

function Asked({ study }: { study: CaseStudy }) {
  const { matches, freeze_date } = study;
  return (
    <header data-part="question" data-tour="case" className={HEADER}>
      {/* The page's motif, shown only where the question fills the screen (app/globals.css). */}
      <span data-part="backdrop" aria-hidden="true" />
      <h1 className={HEADLINE}>{S.title}</h1>
      <div className="space-y-5 lg:grid lg:grid-cols-2 lg:space-y-0">
        <p className="max-w-prose text-lg leading-snug text-chalk lg:pr-10">
          {S.question(dayLabel(freeze_date), matches.before, matches.after)}
        </p>
        <p
          data-part="answer"
          className="border-t-2 border-line pt-4 text-lg font-semibold leading-snug text-chalk md:text-2xl lg:border-t-0 lg:border-l-2 lg:pt-0 lg:pl-10"
        >
          {answerText(shortAnswer(study))}
        </p>
      </div>
      <Attribution />
    </header>
  );
}

export function Question({ study }: { study: CaseStudy }) {
  const found = finds(study);
  return found.length > 0 ? <Found study={study} found={found} /> : <Asked study={study} />;
}
