/**
 * Home's way into the case study. With finds: the page's headline, the combined list, the official
 * result and the finds as magnets. Without: the question, the one-line answer and a small still of
 * the finished board. Server only, so it adds no script to Home, and rendered only when the
 * database holds results.
 *
 * Design position: the words and the figures are the case study page's own, so the two cannot
 * disagree. Where the board is too small for its stamps to be read (phones, and beside the text on
 * a laptop), it drops them and sets the names larger.
 */
import Link from 'next/link';
import { HitMagnet } from '@/components/case-study/Finds';
import { detailOf, SeasonDrawing } from '@/components/case-study/SeasonDrawing';
import {
  finds,
  landingOrder,
  officialRecord,
  shortAnswer,
  together,
  type Find,
} from '@/components/case-study/story';
import { Badge } from '@/components/ui/Badge';
import { buttonClass } from '@/components/ui/Button';
import type { CaseStudy } from '@/lib/api';
import { CASE_STUDY_PATH } from '@/lib/repo-url';
import { answerText, caseStudyStrings } from '@/lib/strings-case-study';

const S = caseStudyStrings;
const BAND = 'grid gap-5 border-b-2 border-line py-8 lg:items-center lg:gap-10';

function Open() {
  return (
    <Link href={CASE_STUDY_PATH} className={buttonClass('secondary', 'md', 'min-h-11')}>
      {S.band.open}
    </Link>
  );
}

function Found({ study, found }: { study: CaseStudy; found: Find[] }) {
  const pair = together(study);
  return (
    <section
      aria-labelledby="home-case-study"
      data-testid="home-case-study"
      className={`${BAND} lg:grid-cols-2`}
    >
      <div className="flex flex-col items-start gap-3">
        <h2 id="home-case-study" className="text-2xl md:text-3xl">
          {S.story.headline(found.length)}
        </h2>
        {pair && (
          <div data-part="together" className="flex flex-col items-start gap-1">
            <p className="max-w-prose text-lg font-semibold leading-snug text-chalk">
              {S.story.together(pair.hits, pair.names, pair.including)}
            </p>
            <Badge>{S.addedLater}</Badge>
          </div>
        )}
        <p className="max-w-prose text-base leading-snug text-chalk">
          {S.story.official(officialRecord(study))}
        </p>
        <Open />
      </div>
      <ul
        aria-label={S.finds.heading}
        className="grid grid-cols-3 gap-x-2 gap-y-4 sm:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4"
      >
        {found.map(({ pick }) => (
          <li key={pick.player_id} className="flex min-w-0 flex-col items-center gap-2 text-center">
            <HitMagnet name={pick.player_name} />
            <span className="text-sm leading-tight text-chalk">{pick.player_name}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Asked({ study }: { study: CaseStudy }) {
  const label = S.band.board(
    landingOrder(study.players).map((p) =>
      S.board.playerSummary(p.player_name, S.stamps[p.label], detailOf(p)),
    ),
  );
  return (
    <section
      aria-labelledby="home-case-study"
      data-testid="home-case-study"
      className={`${BAND} lg:grid-cols-[minmax(0,1fr)_34rem] xl:grid-cols-[minmax(0,1fr)_44rem]`}
    >
      <div className="flex flex-col items-start gap-3">
        <h2 id="home-case-study" className="text-2xl md:text-3xl">
          {S.title}
        </h2>
        <p className="max-w-prose text-lg leading-snug text-chalk">
          {answerText(shortAnswer(study))}
        </p>
        <Open />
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

export function CaseStudyBand({ study }: { study: CaseStudy }) {
  const found = finds(study);
  return found.length > 0 ? <Found study={study} found={found} /> : <Asked study={study} />;
}
