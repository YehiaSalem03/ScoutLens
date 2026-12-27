/**
 * Part two: everyone ScoutLens found and goals plus assists did not, each a magnet with a way to
 * the profile. Server only; drawn only when there is someone to show.
 *
 * Design position: the list is never shown as one-sided. What goals plus assists found and
 * ScoutLens missed is counted under it.
 */
import Link from 'next/link';
import { MagnetToken } from '@/components/ui/MagnetToken';
import type { CaseStudy } from '@/lib/api';
import { positionLabel } from '@/lib/format';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { dayLabel, profileHref } from './format';
import { finds, hitsOnlyBy, notOnMostMinutes, together, type Find } from './story';

const S = caseStudyStrings;

/** A find as a magnet in the board's yellow hit ring. The name is written beside it. */
export function HitMagnet({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      data-part="hit-magnet"
      className="inline-flex shrink-0 rounded-token shadow-[0_0_0_3px_var(--magnet-yellow)]"
    >
      <MagnetToken name={name} tone="red" />
    </span>
  );
}

function place({ pick, place: at, peers }: Find, date: string): string | null {
  return at === null ? null : S.finds.place(at, peers, pick.position_group, date);
}

export function Finds({ study }: { study: CaseStudy }) {
  const found = finds(study);
  if (found.length === 0) return null;
  // Day and month: the year is already on the page.
  const date = dayLabel(study.freeze_date).replace(/ \d{4}$/, '');
  const minutes = notOnMostMinutes(study, found);
  const theirs = hitsOnlyBy(study).length;
  return (
    <section aria-labelledby="case-finds" data-part="finds" className="space-y-4">
      <h2 id="case-finds" className="text-2xl md:text-3xl">
        {S.finds.heading}
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {found.map((find) => (
          <li key={find.pick.player_id} className="min-w-0">
            <Link
              href={profileHref(find.pick.player_id, study.comp_season)}
              className="flex h-full min-h-11 items-center gap-3 rounded-board border-2 border-line bg-slate p-3 hover:border-line-strong"
            >
              <HitMagnet name={find.pick.player_name} />
              <span className="min-w-0">
                <span className="block font-semibold text-chalk">{find.pick.player_name}</span>
                <span className="block text-sm text-chalk-2">
                  {[positionLabel(find.pick.position_group), find.pick.team_name]
                    .filter(Boolean)
                    .join(', ')}
                </span>
                <span className="block text-sm text-chalk">{place(find, date)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="max-w-prose text-sm text-chalk-2">
        {S.finds.placeNote(study.min_minutes_after)} {S.cards.fullSeason}
      </p>
      <div className="max-w-prose space-y-2 text-lg leading-snug text-chalk">
        {minutes > 0 && <p>{S.finds.notMinutes(minutes, found.length)}</p>}
        {theirs > 0 && (
          <p>
            {S.finds.bothWays(theirs)}
            {together(study) && ` ${S.finds.bestTogether}`}
          </p>
        )}
      </div>
    </section>
  );
}
