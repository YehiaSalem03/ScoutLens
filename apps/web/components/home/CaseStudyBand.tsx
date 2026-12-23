/**
 * Home's way into the case study: its question, the one-line answer and a small still of the
 * finished board. Server only, so it adds no script to Home, and rendered only when the database
 * holds results.
 *
 * Design position: the words and the figures are the case study page's own, so the two cannot
 * disagree. Where the board is too small for its stamps to be read (phones, and beside the text on
 * a laptop), it drops them and sets the names larger.
 */
import Link from 'next/link';
import { detailOf, SeasonDrawing } from '@/components/case-study/SeasonDrawing';
import { landingOrder, shortAnswer } from '@/components/case-study/story';
import { buttonClass } from '@/components/ui/Button';
import type { CaseStudy } from '@/lib/api';
import { CASE_STUDY_PATH } from '@/lib/repo-url';
import { answerText, caseStudyStrings } from '@/lib/strings-case-study';

const S = caseStudyStrings;

export function CaseStudyBand({ study }: { study: CaseStudy }) {
  const label = S.band.board(
    landingOrder(study.players).map((p) =>
      S.board.playerSummary(p.player_name, S.stamps[p.label], detailOf(p)),
    ),
  );
  return (
    <section
      aria-labelledby="home-case-study"
      data-testid="home-case-study"
      className="grid gap-5 border-b-2 border-line py-8 lg:grid-cols-[minmax(0,1fr)_34rem] lg:items-center lg:gap-10 xl:grid-cols-[minmax(0,1fr)_44rem]"
    >
      <div className="flex flex-col items-start gap-3">
        <h2 id="home-case-study" className="text-2xl md:text-3xl">
          {S.title}
        </h2>
        <p className="max-w-prose text-lg leading-snug text-chalk">
          {answerText(shortAnswer(study))}
        </p>
        <Link href={CASE_STUDY_PATH} className={buttonClass('secondary', 'md', 'min-h-11')}>
          {S.band.open}
        </Link>
      </div>
      <div className="w-full max-w-3xl">
        <SeasonDrawing
          study={study}
          orientation="horizontal"
          still
          label={label}
          className="md:hidden lg:block xl:hidden"
        />
        <SeasonDrawing
          study={study}
          orientation="horizontal"
          label={label}
          className="hidden md:block lg:hidden xl:block"
        />
      </div>
    </section>
  );
}
