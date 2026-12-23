/**
 * Part one: the question, the date it is asked on and the short answer, all in the first HTML. No
 * entrance animation, so the heading and the answer are painted at once.
 */
import { StatsBombLogo } from '@/components/layout/StatsBombLogo';
import type { CaseStudy } from '@/lib/api';
import { answerText, caseStudyStrings } from '@/lib/strings-case-study';
import { dayLabel } from './format';
import { shortAnswer } from './story';

export function Question({ study }: { study: CaseStudy }) {
  const S = caseStudyStrings;
  const { matches, freeze_date } = study;
  return (
    <header data-part="question" data-tour="case" className="space-y-5 pt-8 md:pt-14">
      {/* The page's motif, shown only where the question fills the screen (app/globals.css). */}
      <span data-part="backdrop" aria-hidden="true" />
      <h1 className="text-3xl leading-tight tracking-tight md:text-5xl">{S.title}</h1>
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
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-chalk-2">
        <StatsBombLogo />
        <p>{S.attribution}</p>
      </div>
    </header>
  );
}
