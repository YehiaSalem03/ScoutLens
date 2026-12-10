import { GitCompareArrows } from 'lucide-react';
import Link from 'next/link';
import type { Card } from '@scoutlens/shared';
import { Badge } from '@/components/ui/Badge';
import { buttonClass } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { Stat } from '@/components/ui/Stat';
import type { PlayerHeader as Header } from '@/lib/api';
import { compLabel, displayName, formatAge, positionLabel } from '@/lib/format';
import { strings } from '@/lib/strings';
import { AddToShortlist } from './AddToShortlist';
import { headlineStats } from './metric-rows';
import { HERO_END_ID, StickyPlayerBar } from './StickyPlayerBar';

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
 * Profile hero (server component: deterministic, no client state). Every figure on the page is
 * read from `comp_season`; the other seasons are plain links that reload the profile for that
 * season, so the URL always says which season the numbers are from. The takeaway is the
 * highlights card's own deterministic sentence, and the four stats are the position's key
 * metrics with their percentiles (or plain facts when the player is under the minutes bar).
 * Once the hero scrolls away a compact bar keeps the name and the actions in reach.
 */
export function PlayerHeader({
  header,
  takeaway,
  keyMetrics,
}: {
  header: Header;
  takeaway: string | null;
  keyMetrics: Card | null;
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
  const metrics = headlineStats(keyMetrics);
  const compareHref = `/compare?ids=${header.player_id}&comp=${encodeURIComponent(header.comp_season)}`;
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
      <PageHeader
        kicker={
          strings.profile.kicker(header.team_name, position) ||
          compLabel(header.comp_season, [header])
        }
        title={name}
        takeaway={takeaway || undefined}
        actions={
          <>
            <Link href={compareHref} className={buttonClass('secondary', 'md')}>
              <GitCompareArrows aria-hidden="true" className="size-4" />
              {strings.profile.compareLink}
            </Link>
            <AddToShortlist player={shortlistEntry(header)} />
          </>
        }
        stats={
          <div className="space-y-3">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
              {name !== header.name && <span>{header.name}</span>}
              <span>{header.team_name ?? '–'}</span>
              <Badge>{position}</Badge>
              <span>{age}</span>
              <span>{strings.profile.minutesApps(header.minutes, header.matches)}</span>
              <span>{compLabel(header.comp_season, [header])}</span>
            </p>
            <div role="group" aria-label={strings.profile.heroStatsLabel}>
              <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {metrics.length > 0 ? (
                  metrics.map((m) => (
                    <Stat
                      key={m.id}
                      size="lg"
                      label={m.label}
                      value={m.value}
                      hint={
                        m.percentile === null
                          ? strings.profile.notAvailable
                          : strings.profile.percentile(m.percentile)
                      }
                    />
                  ))
                ) : (
                  <>
                    <Stat
                      size="lg"
                      label={strings.profile.heroFallback.minutes}
                      value={Math.round(header.minutes)}
                    />
                    <Stat
                      size="lg"
                      label={strings.profile.heroFallback.appearances}
                      value={header.matches}
                    />
                    <Stat
                      size="lg"
                      label={strings.profile.heroFallback.age}
                      value={formatAge(header.age_at_start)}
                    />
                  </>
                )}
              </dl>
            </div>
            {others.length > 0 && (
              <nav
                aria-label={strings.profile.seasonLabel}
                className="flex flex-wrap gap-2 text-xs"
              >
                {others.map((s) => (
                  <Link
                    key={s.comp_season}
                    href={`/players/${header.player_id}?comp=${encodeURIComponent(s.comp_season)}`}
                    className="rounded border border-line px-2 py-1 text-brand-500 hover:bg-surface-raised"
                  >
                    {strings.profile.seasonLink(compLabel(s.comp_season, [s]), s.team_name)}
                  </Link>
                ))}
              </nav>
            )}
          </div>
        }
      />
      <div id={HERO_END_ID} aria-hidden="true" />
    </>
  );
}
