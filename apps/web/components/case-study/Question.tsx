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
    <header className="space-y-5 pt-8 md:pt-14">
      <h1 className="max-w-4xl text-3xl leading-tight tracking-tight md:text-5xl">{S.title}</h1>
      <p className="max-w-prose text-lg leading-snug text-chalk">
        {S.question(dayLabel(freeze_date), matches.before, matches.after)}
      </p>
      <p
        data-part="answer"
        className="max-w-3xl border-t-2 border-line pt-4 text-xl font-semibold leading-snug text-chalk md:text-2xl"
      >
        {answerText(shortAnswer(study))}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-chalk-2">
        <StatsBombLogo />
        <p>{S.attribution}</p>
      </div>
    </header>
  );
}
