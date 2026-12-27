/**
 * Part three: how the test was kept honest, in three steps and a link to the rules. Server only.
 *
 * Design position: the rules written first were those of ScoutLens's own list, and the words say
 * so, since the combined list and the second measure came later.
 */
import type { CaseStudy } from '@/lib/api';
import { CASE_STUDY_FILES, repoFileUrl } from '@/lib/repo-url';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { dayLabel } from './format';
import { headToHead } from './story';

const S = caseStudyStrings.steps;

export function Steps({ study }: { study: CaseStudy }) {
  const { matches } = study;
  const steps = [
    { title: S.freezeTitle, body: S.freeze(matches.before) },
    { title: S.hideTitle, body: S.hide(matches.after, headToHead(study).picks) },
    { title: S.checkTitle, body: S.check(study.hit_percentile) },
  ];
  return (
    <section aria-labelledby="case-steps" data-part="steps" className="space-y-4">
      <h2 id="case-steps" className="text-2xl md:text-3xl">
        {S.heading(dayLabel(study.freeze_date))}
      </h2>
      <ol className="grid gap-4 md:grid-cols-3">
        {steps.map((step) => (
          <li key={step.title} className="space-y-1 border-t-2 border-line pt-3">
            <h3 className="text-lg font-semibold text-chalk">{step.title}</h3>
            <p className="text-base text-chalk-2">{step.body}</p>
          </li>
        ))}
      </ol>
      <div>
        <p className="max-w-prose text-base text-chalk">{S.rules}</p>
        <a
          href={repoFileUrl(CASE_STUDY_FILES.rules)}
          className="inline-flex min-h-11 items-center text-chalk underline underline-offset-4"
        >
          {S.rulesLink}
        </a>
      </div>
    </section>
  );
}
