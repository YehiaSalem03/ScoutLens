import Link from 'next/link';
import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import { notFound } from 'next/navigation';
import { InvestigatePanel } from '@/components/ai/InvestigatePanel';
import { TabPlaceholder } from '@/components/team/TabPlaceholder';
import { TeamCards } from '@/components/team/TeamCards';
import { TeamTabs } from '@/components/team/TeamTabs';
import { fetchMeta, fetchTeamHeader, type TeamHeader } from '@/lib/api';
import { strings } from '@/lib/strings';
import { parseComp, parseTab, parseWindow, teamHref } from '@/lib/team-params';
import { ErrorState } from '@/components/ui/ErrorState';

/**
 * Team page (server shell): header, the tab bar and the window switch are rendered here from the
 * URL; the cards of the Overview and Insights tabs are client components that fetch the one team
 * dashboard. What-if and Investigate are placeholders that say what is missing. If the API is
 * down the page says so in an alert instead of throwing, and an unknown team is a real 404.
 */
export default async function TeamPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const teamId = Number(id);
  if (!Number.isInteger(teamId) || teamId <= 0) notFound();

  let header: TeamHeader | null;
  try {
    header = await fetchTeamHeader(teamId, parseComp(query.comp));
  } catch {
    return (
      <ErrorState title={strings.teams.headerErrorTitle} className="mx-auto max-w-3xl">
        {strings.teams.headerErrorBody}
      </ErrorState>
    );
  }
  if (!header) notFound();

  const meta = await fetchMeta().catch(() => null);
  const tab = parseTab(query.tab);
  const window = parseWindow(query.window);
  const comp = header.comp_season;
  const others = header.seasons.filter((s) => s.comp_season !== comp);
  const compName = [header.competition_name, header.season_name].filter(Boolean).join(' ') || comp;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <header className="space-y-2 rounded-lg border border-line bg-surface p-4">
        <Breadcrumbs
          items={[
            { label: strings.nav.teams, href: `/teams?comp=${encodeURIComponent(comp)}` },
            { label: header.name },
          ]}
        />
        <h1 className="text-2xl font-semibold">{header.name}</h1>
        <p className="flex flex-wrap gap-x-4 text-sm text-ink-muted">
          <span>{compName}</span>
          <span>{strings.teams.rankLine(header.rank, header.teams)}</span>
          <span>{strings.teams.matchesLine(header.matches)}</span>
        </p>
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
                href={teamHref(teamId, { comp: s.comp_season })}
                className="rounded border border-line px-2 py-1 text-brand-500 hover:bg-surface-raised"
              >
                {[s.competition_name, s.season_name].filter(Boolean).join(' ') || s.comp_season}
              </Link>
            ))}
          </nav>
        )}
      </header>
      <TeamTabs teamId={teamId} comp={comp} tab={tab} window={window} />
      {tab === 'whatif' ? (
        <TabPlaceholder kind="whatif" />
      ) : tab === 'investigate' ? (
        <InvestigatePanel teamId={teamId} comp={comp} />
      ) : (
        <TeamCards teamId={teamId} comp={comp} window={window} tab={tab} dataVersion={meta?.data_version ?? 'unknown'} />
      )}
    </div>
  );
}
