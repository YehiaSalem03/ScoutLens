/** Part six: the four steps in order, what the result does not show, and the evidence. */
import type { CaseStudy } from '@/lib/api';
import { CASE_STUDY_FILES, repoFileUrl } from '@/lib/repo-url';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { dayLabel } from './format';
import { picksOf } from './story';

const M = caseStudyStrings.method;

export function Method({ study }: { study: CaseStudy }) {
  const { matches } = study;
  const body = {
    freeze: M.freeze(dayLabel(study.freeze_date), matches.before),
    pick: M.pick(study.picks_per_group, study.min_minutes_before),
    wait: M.wait(matches.after, matches.last_date ? dayLabel(matches.last_date) : ''),
    score: M.score(study.hit_percentile, study.min_minutes_after),
  };
  const picks = picksOf(study, 'scoutlens').filter((p) => p.counted).length;
  return (
    <section aria-labelledby="case-method" className="space-y-8">
      <h2 id="case-method" className="text-2xl md:text-3xl">
        {M.heading}
      </h2>
      <ol className="grid gap-x-8 gap-y-5 md:grid-cols-2 lg:grid-cols-4">
        {M.steps.map((step) => (
          <li key={step.id} className="border-t-2 border-line pt-3">
            <h3 className="text-lg font-semibold text-chalk">{step.title}</h3>
            <p className="mt-1 text-base text-chalk-2">{body[step.id]}</p>
          </li>
        ))}
      </ol>
      <p data-part="original-ratings" className="max-w-prose text-base text-chalk">
        {M.originalRatings}
      </p>
      <div className="grid gap-8 md:grid-cols-[2fr_1fr]">
        <div>
          <h3 className="text-lg font-semibold text-chalk">{M.limitsHeading}</h3>
          <ul className="mt-2 max-w-prose list-disc space-y-1 pl-5 text-base text-chalk-2">
            {M.limits(picks).map((limit) => (
              <li key={limit}>{limit}</li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="text-lg font-semibold text-chalk">{M.linksHeading}</h3>
          <ul className="mt-2">
            {(Object.keys(CASE_STUDY_FILES) as (keyof typeof CASE_STUDY_FILES)[]).map((key) => (
              <li key={key}>
                <a
                  href={repoFileUrl(CASE_STUDY_FILES[key])}
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center text-base underline underline-offset-4"
                >
                  {caseStudyStrings.links[key]}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
