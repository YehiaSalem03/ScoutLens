import Link from 'next/link';
import { AskAbout } from '@/components/ai/AskAbout';
import { Badge } from '@/components/ui/Badge';
import { ShareButton } from '@/components/ui/ShareButton';
import { resolveCard } from '@/hooks/resolveCard';
import type { Dashboard } from '@scoutlens/shared';
import type { SquadLineup, TeamHeader } from '@/lib/api';
import { strings } from '@/lib/strings';
import { teamHref } from '@/lib/team-params';
import { HeadlineFigure } from './HeadlineFigure';
import { HeroKpis } from './HeroKpis';
import { SeasonGlance } from './SeasonGlance';
import { XiBoard } from './XiBoard';

/**
 * The team page's hero, the board (server component): the team, the points-versus-expected tally
 * with one sentence of evidence from the points card, the season at a glance, and the team's
 * most-used eleven as magnets in its formation. Beneath it, the metrics where the team stands furthest from mid-table. All of
 * it comes from the same dashboard the cards below share, so nothing here is a second source; the
 * lineup is optional and the hero stands without it.
 */
export function TeamHero({
  header,
  dashboard,
  compName,
  lineup = null,
}: {
  header: TeamHeader;
  dashboard: Dashboard | null;
  compName: string;
  lineup?: SquadLineup | null;
}) {
  const points = dashboard ? resolveCard(dashboard, 'points_left') : null;
  const kpis = dashboard ? resolveCard(dashboard, 'hero_kpis') : null;
  const pointsCard = points?.state === 'ready' && points.card.has_data ? points.card : null;
  const kpiCard = kpis?.state === 'ready' && kpis.card.has_data ? kpis.card : null;
  const others = header.seasons.filter((s) => s.comp_season !== header.comp_season);
  const xi = lineup ? <XiBoard lineup={lineup} comp={header.comp_season} /> : null;
  return (
    <div className="space-y-6">
      <header
        className={`-mx-4 grid gap-8 bg-slate px-4 py-6 md:mx-0 md:rounded-board md:p-10 ${
          xi ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]' : ''
        }`}
      >
        <div className="min-w-0 space-y-5">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-base text-chalk-2">{compName}</p>
              <ShareButton />
            </div>
            <h1 className="text-3xl font-extrabold leading-none tracking-tight md:text-5xl">
              {header.name}
            </h1>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-chalk-2">
              <Badge>{strings.teams.rankLine(header.rank, header.teams)}</Badge>
              <span>{strings.teams.matchesLine(header.matches)}</span>
            </p>
          </div>
          {pointsCard ? (
            <HeadlineFigure card={pointsCard} />
          ) : (
            <p className="text-base text-chalk-2">{strings.teams.heroNoData}</p>
          )}
          {header.glance && header.matches > 0 && (
            <SeasonGlance
              glance={header.glance}
              comp={header.comp_season}
              teamId={header.team_id}
            />
          )}
          {header.caveats.length > 0 && (
            <ul aria-label={strings.card.caveatLabel} className="text-sm text-warn">
              {header.caveats.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
          {others.length > 0 && (
            <nav aria-label={strings.teams.seasonLabel} className="flex flex-wrap gap-2 text-sm">
              {others.map((s) => (
                <Link
                  key={s.comp_season}
                  href={teamHref(header.team_id, { comp: s.comp_season })}
                  className="rounded-token border border-line-strong px-3 py-1 text-chalk hover:bg-slate-2"
                >
                  {[s.competition_name, s.season_name].filter(Boolean).join(' ') || s.comp_season}
                </Link>
              ))}
            </nav>
          )}
        </div>
        {xi}
      </header>
      {kpiCard && (
        <div aria-label={strings.teams.heroStatsLabel} role="group" className="space-y-1">
          <div className="flex justify-end">
            <AskAbout
              cardId="hero_kpis"
              title={strings.teams.heroStatsLabel}
              scope={{ view: 'team', id: header.team_id, comp: header.comp_season }}
            />
          </div>
          <HeroKpis card={kpiCard} />
        </div>
      )}
    </div>
  );
}
