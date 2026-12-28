/**
 * The season as a pitch: standing before the freeze on one half, after it on the other. Server
 * drawn in its finished state, flat from `md` and upright below it (SeasonDrawing.tsx).
 *
 * The board, its date labels, the closing sentence and "Play again" are what the
 * page pins and the reveal (reveal.ts) plays on. The results after the board are real text, so
 * nothing is told by colour or position alone.
 */
import type { CaseStudy } from '@/lib/api';
import { Badge } from '@/components/ui/Badge';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { dayLabel, monthLabel } from './format';
import { RevealLoader } from './RevealLoader';
import { revealData } from './reveal-timeline';
import { detailOf, SeasonDrawing } from './SeasonDrawing';
import { tone } from './season-parts';
import { closingTally, landingOrder } from './story';

const B = caseStudyStrings.board;

function Swatch({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block size-3.5 shrink-0 rounded-token', className)}
      style={style}
    />
  );
}

const ring = '0 0 0 2px var(--magnet-yellow)';

export function SeasonBoard({ study }: { study: CaseStudy }) {
  const { matches, freeze_date } = study;
  const first = matches.first_date ? monthLabel(matches.first_date) : '';
  const last = matches.last_date ? dayLabel(matches.last_date) : '';
  const tally = closingTally(study.players);
  return (
    <figure data-part="board" className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        <p className="text-sm text-chalk-2 md:order-1">
          <span className="block font-semibold text-chalk lg:text-lg">
            {B.beforeSpan(first, dayLabel(freeze_date))}
          </span>
          <span data-part="axis">
            {B.beforeAxis}, <span className="md:hidden">{B.bestRight}</span>
            <span className="hidden md:inline">{B.bestTop}</span>
          </span>
        </p>
        <div className="order-2 md:order-3 md:col-span-2">
          <SeasonDrawing study={study} orientation="horizontal" className="hidden md:block" />
          <SeasonDrawing
            study={study}
            orientation="vertical"
            className="mx-auto block max-w-md md:hidden"
          />
        </div>
        {/* From the halfway line, so the running date starts where the second half does. */}
        <p className="order-3 text-sm text-chalk-2 md:order-2">
          <span className="block font-semibold text-chalk lg:text-lg">
            {B.afterSpan(dayLabel(freeze_date))}{' '}
            {/* The reveal runs this date; screen readers always get the real end. */}
            <span
              data-part="date"
              aria-hidden="true"
              className="inline-block w-[17ch] text-left tabular-nums"
            >
              {last}
            </span>
            <span className="sr-only">{last}</span>
          </span>
          <span data-part="axis">
            {B.afterAxis}, <span className="md:hidden">{B.bestRight}</span>
            <span className="hidden md:inline">{B.bestTop}</span>
          </span>
        </p>
      </div>
      <figcaption className="flex flex-col items-start gap-2 md:flex-row md:items-center md:justify-between md:gap-6">
        {tally.total > 0 && (
          <p data-part="closing" className="text-lg font-semibold text-chalk md:text-2xl">
            {caseStudyStrings.closing(tally.total, tally.above, tally.picked)}
          </p>
        )}
        <button
          type="button"
          data-part="replay"
          className={buttonClass('secondary', 'md', 'min-h-11 shrink-0 md:ml-auto')}
        >
          {B.playAgain}
        </button>
      </figcaption>
      <RevealLoader data={revealData(study)} />
    </figure>
  );
}

/** The same results as words, with what the marks mean; after the board and its cards. */
export function SeasonResults({ study }: { study: CaseStudy }) {
  return (
    <div data-part="season-results" className="space-y-4">
      <ul data-part="results" className="grid gap-3 md:grid-cols-3">
        {landingOrder(study.players).map((p) => (
          <li
            key={p.player_id}
            data-part="result"
            data-player={p.key}
            className="border-t-2 border-line pt-2"
          >
            <p className="flex items-center gap-2 font-semibold text-chalk">
              <Swatch
                style={{
                  background: p.after.hit ? tone(p) : 'transparent',
                  border: `2px solid ${tone(p)}`,
                  boxShadow: p.after.hit ? ring : undefined,
                }}
              />
              {p.player_name}
            </p>
            <p data-part="result-stamp" data-player={p.key} className="mt-1 text-lg text-chalk">
              {caseStudyStrings.stamps[p.label]}
            </p>
            <p className="text-sm text-chalk-2">{detailOf(p)}</p>
            {p.after.percentile_danger !== null && (
              <p data-part="result-danger" className="text-sm text-chalk-2">
                {B.afterDanger(p.after.percentile_danger, p.after.hit_danger)}{' '}
                <Badge>{caseStudyStrings.addedLater}</Badge>
              </p>
            )}
          </li>
        ))}
      </ul>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-chalk-2">
        <li className="flex items-center gap-2">
          <Swatch className="bg-magnet-red" />
          {B.legendPicked}
        </li>
        <li className="flex items-center gap-2">
          <Swatch className="bg-magnet-neutral" />
          {B.legendPlain}
        </li>
        <li className="flex items-center gap-2">
          <Swatch className="bg-magnet-neutral" style={{ boxShadow: ring }} />
          {B.legendHit}
        </li>
        <li className="flex items-center gap-2">
          <Swatch className="border-2 border-magnet-neutral" />
          {B.legendMiss}
        </li>
        <li>{B.legendLine(study.hit_percentile)}</li>
      </ul>
      <p className="max-w-prose text-sm text-chalk-2">{B.joins}</p>
    </div>
  );
}
