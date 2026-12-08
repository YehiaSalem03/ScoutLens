import Link from 'next/link';
import type { PlayerHeader as Header } from '@/lib/api';
import { strings } from '@/lib/strings';
import { AddToShortlist } from './AddToShortlist';

/**
 * Profile header (server component: deterministic, no client state). Every figure on the page is
 * read from `comp_season`; the other seasons are plain links that reload the profile for that
 * season, so the URL always says which season the numbers are from.
 */
export function PlayerHeader({ header }: { header: Header }) {
  const others = header.seasons.filter((s) => s.comp_season !== header.comp_season);
  return (
    <header className="space-y-3 rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{header.name}</h1>
          {header.nickname && header.nickname !== header.name && (
            <p className="text-sm text-ink-muted">{header.nickname}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/players/${header.player_id}/similar?comp=${encodeURIComponent(header.comp_season)}`}
            className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-surface-raised"
          >
            {strings.profile.similarLink}
          </Link>
          <Link
            href={`/compare?ids=${header.player_id}&comp=${encodeURIComponent(header.comp_season)}`}
            className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-surface-raised"
          >
            {strings.profile.compareLink}
          </Link>
          <Link
            href={`/players/${header.player_id}/report?comp=${encodeURIComponent(header.comp_season)}`}
            className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-surface-raised"
          >
            {strings.profile.reportLink}
          </Link>
          <AddToShortlist
            player={{
              player_id: header.player_id,
              comp_season: header.comp_season,
              name: header.name,
              team_name: header.team_name,
              position_group: header.position_group,
              minutes: header.minutes,
            }}
          />
        </div>
      </div>
      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <div>
          <dt className="sr-only">Team</dt>
          <dd>{header.team_name ?? '–'}</dd>
        </div>
        <div>
          <dt className="sr-only">Position</dt>
          <dd>{header.position_group ? strings.positions[header.position_group] : strings.profile.noPosition}</dd>
        </div>
        <div>
          <dt className="sr-only">Age</dt>
          <dd>{header.age_at_start === null ? strings.profile.ageUnknown : strings.profile.ageKnown(header.age_at_start)}</dd>
        </div>
        <div>
          <dt className="sr-only">Minutes</dt>
          <dd>{strings.profile.minutesApps(header.minutes, header.matches)}</dd>
        </div>
        <div>
          <dt className="sr-only">{strings.profile.seasonLabel}</dt>
          <dd className="text-ink-muted">
            {[header.competition_name, header.season_name].filter(Boolean).join(' ') || header.comp_season}
          </dd>
        </div>
      </dl>
      {others.length > 0 && (
        <nav aria-label={strings.profile.seasonLabel} className="flex flex-wrap gap-2 text-xs">
          {others.map((s) => (
            <Link
              key={s.comp_season}
              href={`/players/${header.player_id}?comp=${encodeURIComponent(s.comp_season)}`}
              className="rounded border border-line px-2 py-1 text-brand-500 hover:bg-surface-raised"
            >
              {strings.profile.seasonLink(
                [s.competition_name, s.season_name].filter(Boolean).join(' ') || s.comp_season,
                s.team_name,
              )}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
