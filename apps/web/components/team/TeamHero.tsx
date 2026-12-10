import Link from 'next/link';
import { Badge } from '@/components/ui/Badge';
import { PageHeader } from '@/components/ui/PageHeader';
import { resolveCard } from '@/hooks/resolveCard';
import type { Dashboard } from '@scoutlens/shared';
import type { TeamHeader } from '@/lib/api';
import { strings } from '@/lib/strings';
import { teamHref } from '@/lib/team-params';
import { HeadlineFigure } from './HeadlineFigure';
import { HeroKpis } from './HeroKpis';

/**
 * The team page's hero band (server component): competition as the kicker, the team, the
 * deterministic one-sentence takeaway from the points card, and the figures the page opens with,
 * "pts vs expected" first, then the metrics where the team stands furthest from mid-table. These
 * come from the same dashboard the cards below share, so nothing here is a second source.
 */
export function TeamHero({
  header,
  dashboard,
  compName,
}: {
  header: TeamHeader;
  dashboard: Dashboard | null;
  compName: string;
}) {
  const points = dashboard ? resolveCard(dashboard, 'points_left') : null;
  const kpis = dashboard ? resolveCard(dashboard, 'hero_kpis') : null;
  const pointsCard = points?.state === 'ready' && points.card.has_data ? points.card : null;
  const kpiCard = kpis?.state === 'ready' && kpis.card.has_data ? kpis.card : null;
  const others = header.seasons.filter((s) => s.comp_season !== header.comp_season);
  return (
    <PageHeader
      kicker={compName}
      title={header.name}
      takeaway={pointsCard?.insight || undefined}
      stats={
        <div className="space-y-3">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
            <Badge>{strings.teams.rankLine(header.rank, header.teams)}</Badge>
            <span>{strings.teams.matchesLine(header.matches)}</span>
          </p>
          {pointsCard || kpiCard ? (
            <div
              aria-label={strings.teams.heroStatsLabel}
              role="group"
              className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
            >
              {pointsCard && <HeadlineFigure card={pointsCard} />}
              {kpiCard && <HeroKpis card={kpiCard} />}
            </div>
          ) : (
            <p className="text-sm text-ink-muted">{strings.teams.heroNoData}</p>
          )}
          {header.caveats.length > 0 && (
            <ul aria-label={strings.card.caveatLabel} className="text-xs text-warning">
              {header.caveats.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
          {others.length > 0 && (
            <nav aria-label={strings.teams.seasonLabel} className="flex flex-wrap gap-2 text-xs">
              {others.map((s) => (
                <Link
                  key={s.comp_season}
                  href={teamHref(header.team_id, { comp: s.comp_season })}
                  className="rounded border border-line px-2 py-1 text-brand-500 hover:bg-surface-raised"
                >
                  {[s.competition_name, s.season_name].filter(Boolean).join(' ') || s.comp_season}
                </Link>
              ))}
            </nav>
          )}
        </div>
      }
    />
  );
}
