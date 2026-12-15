import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { InvestigatePanel } from '@/components/ai/InvestigatePanel';
import { TeamCards } from '@/components/team/TeamCards';
import { TeamHero } from '@/components/team/TeamHero';
import { TeamTabs } from '@/components/team/TeamTabs';
import { WhatIfPanel } from '@/components/team/WhatIfPanel';
import {
  fetchLineup,
  fetchMeta,
  fetchTeamDashboard,
  fetchTeamHeader,
  type SquadLineup,
  type TeamHeader,
} from '@/lib/api';
import { previewMetadata } from '@/lib/og/metadata';
import { loadTeamPreview } from '@/lib/og/preview-data';
import { strings } from '@/lib/strings';
import { parseComp, parseTab, parseWindow } from '@/lib/team-params';
import { ErrorState } from '@/components/ui/ErrorState';

/** The title and description of a shared link: the team and its points against expected points. */
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const preview = await loadTeamPreview(Number(id), parseComp(query.comp));
  return preview ? previewMetadata(preview) : {};
}

/**
 * Team page (server shell): the board hero and the tab bar are rendered here from the URL; the cards of the Overview and Insights tabs are client components seeded with the one team
 * dashboard fetched here for the hero. What-if links into the squad lab with this team chosen. If the API is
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

  const tab = parseTab(query.tab);
  const window = parseWindow(query.window);
  const comp = header.comp_season;
  const compName = [header.competition_name, header.season_name].filter(Boolean).join(' ') || comp;
  const [meta, dashboard, lineup] = await Promise.all([
    fetchMeta().catch(() => null),
    fetchTeamDashboard(teamId, comp, window).catch(() => null),
    fetchLineup(teamId, comp).catch((): SquadLineup | null => null),
  ]);

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <Breadcrumbs
        items={[
          { label: strings.nav.teams, href: `/teams?comp=${encodeURIComponent(comp)}` },
          { label: header.name },
        ]}
      />
      <TeamHero header={header} dashboard={dashboard} compName={compName} lineup={lineup} />
      <TeamTabs teamId={teamId} comp={comp} tab={tab} />
      {tab === 'whatif' ? (
        <WhatIfPanel teamId={teamId} comp={comp} />
      ) : tab === 'investigate' ? (
        <InvestigatePanel teamId={teamId} comp={comp} />
      ) : (
        <TeamCards
          teamId={teamId}
          comp={comp}
          window={window}
          tab={tab}
          dataVersion={meta?.data_version ?? 'unknown'}
          initialDashboard={dashboard}
        />
      )}
    </div>
  );
}
