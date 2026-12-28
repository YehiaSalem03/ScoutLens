import { GitCompareArrows } from 'lucide-react';
import Link from 'next/link';
import { BoardShotMap } from '@/components/pitch/BoardShotMap';
import { Badge } from '@/components/ui/Badge';
import { buttonClass } from '@/components/ui/Button';
import { RoleBadge } from '@/components/similar/RoleBadge';
import { ShareButton } from '@/components/ui/ShareButton';
import type { PlayerHeader as Header } from '@/lib/api';
import { compLabel, displayName, formatAge, positionLabel } from '@/lib/format';
import { strings } from '@/lib/strings';
import { AddToShortlist } from './AddToShortlist';
import type { BoardTally } from './board-hero';
import { FadeLift } from './FadeLift';
import { HERO_END_ID, StickyPlayerBar } from './StickyPlayerBar';
import { TallyTicker } from './TallyTicker';

/** What the shortlist stores for this player, in the season on screen. */
export function shortlistEntry(header: Header) {
  return {
    player_id: header.player_id,
    comp_season: header.comp_season,
    name: displayName(header),
    team_name: header.team_name,
    position_group: header.position_group,
    minutes: header.minutes,
  };
}

/**
 * Profile hero, the board (server component: deterministic, no client state). The player's shots
 * sit on the attacking third of a pitch with his magnet at their average position, beside the
 * goals-from-expected tally and one finding. Every figure on the page is read from `comp_season`;
 * the other seasons are plain links that reload the profile for that season, so the URL always
 * says which season the numbers are from. Without usable shots the board falls back to the
 * highlights card's own deterministic sentence. Once the hero scrolls away a compact bar keeps the
 * name and the actions in reach.
 */
export function PlayerHeader({
  header,
  tally,
  takeaway,
}: {
  header: Header;
  tally: BoardTally | null;
  takeaway: string | null;
}) {
  const others = header.seasons.filter((s) => s.comp_season !== header.comp_season);
  const name = displayName(header);
  const position = header.position_group
    ? positionLabel(header.position_group)
    : strings.profile.noPosition;
  const age =
    header.age_at_start === null
      ? strings.profile.ageUnknown
      : strings.profile.ageKnown(header.age_at_start);
  const compareHref = `/compare?ids=${header.player_id}&comp=${encodeURIComponent(header.comp_season)}`;
  const B = strings.profile.board;
  const finding = tally ? B.finding(tally.goals, tally.npxg) : takeaway;
  return (
    <>
      <StickyPlayerBar
        name={name}
        team={header.team_name}
        position={position}
        age={formatAge(header.age_at_start)}
        minutes={Math.round(header.minutes)}
        compareHref={compareHref}
        player={shortlistEntry(header)}
      />
      <header
        data-demo="player"
        className={`-mx-4 grid gap-6 bg-slate px-4 py-6 md:mx-0 md:gap-10 md:rounded-board md:p-10 ${
          tally ? 'lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]' : ''
        }`}
      >
        <div className="min-w-0 space-y-5">
          <div className="space-y-3">
            <FadeLift>
              <h1 className="text-3xl font-extrabold leading-none tracking-tight md:text-5xl">
                {name}
              </h1>
            </FadeLift>
            <FadeLift delay={0.08}>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-chalk-2">
                {/* Some full names arrive with their apostrophe doubled. */}
                {name !== header.name && <span>{header.name.replaceAll("''", "'")}</span>}
                <span className="font-semibold text-chalk">{header.team_name ?? '–'}</span>
                <Badge>{position}</Badge>
                {header.role_label && <RoleBadge label={header.role_label} />}
                <span>{age}</span>
                <span>{strings.profile.minutesApps(header.minutes, header.matches)}</span>
                <span>{compLabel(header.comp_season, [header])}</span>
              </p>
            </FadeLift>
          </div>
          {tally && (
            <div
              role="group"
              aria-label={B.tallyLabel}
              className="flex items-end gap-5 border-y-2 border-line py-4"
            >
              <p className="grid">
                <span className="type-display num text-3xl leading-none md:text-5xl">
                  <TallyTicker value={tally.goals} kind="goals" />
                </span>
                <span className="text-sm text-chalk-2">
                  <span aria-hidden="true" className="text-magnet-red">
                    ●
                  </span>{' '}
                  {B.goals}
                </span>
              </p>
              <span className="pb-6 font-semibold text-chalk-2">{B.from}</span>
              <p className="grid">
                <span className="type-display num text-3xl leading-none md:text-5xl">
                  <TallyTicker value={tally.npxg} kind="xg" />
                </span>
                <span className="text-sm text-chalk-2">{B.expected}</span>
              </p>
            </div>
          )}
          {finding && <p className="max-w-prose text-lg leading-snug">{finding}</p>}
          <div className="flex flex-wrap gap-2">
            <AddToShortlist player={shortlistEntry(header)} />
            <Link href={compareHref} className={buttonClass('secondary', 'md')}>
              <GitCompareArrows aria-hidden="true" className="size-4" />
              {strings.profile.compareLink}
            </Link>
            <ShareButton />
          </div>
          {others.length > 0 && (
            <nav aria-label={strings.profile.seasonLabel} className="flex flex-wrap gap-2 text-sm">
              {others.map((s) => (
                <Link
                  key={s.comp_season}
                  href={`/players/${header.player_id}?comp=${encodeURIComponent(s.comp_season)}`}
                  className="rounded-ctl border border-line px-2 py-1 text-chalk underline hover:bg-slate-2"
                >
                  {strings.profile.seasonLink(compLabel(s.comp_season, [s]), s.team_name)}
                </Link>
              ))}
            </nav>
          )}
        </div>
        {tally && <BoardShotMap shots={tally.shots} playerName={name} />}
      </header>
      <div id={HERO_END_ID} aria-hidden="true" />
    </>
  );
}
