import { SquadLabView } from '@/components/squad-lab/SquadLabView';
import { fetchLeagueTable, fetchLineup, fetchMeta } from '@/lib/api';
import { squadLabParamsCache } from '@/lib/squad-lab-params';
import { strings } from '@/lib/strings';

/**
 * Squad lab (server shell). Reads `?team=&comp=`, lists the teams of the default competition for
 * the picker and, when a team is chosen, fetches its lineup so the first paint has the formation.
 * Any failure degrades to the client view, which has its own states.
 */
export default async function SquadLabPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await squadLabParamsCache.parse(searchParams);
  const comp = params.comp ?? undefined;
  const [meta, table, lineup] = await Promise.all([
    fetchMeta().catch(() => null),
    fetchLeagueTable(comp).catch(() => null),
    params.team !== null ? fetchLineup(params.team, comp).catch(() => null) : Promise.resolve(null),
  ]);
  const teams = (table?.rows ?? [])
    .map((r) => ({ team_id: r.team_id, name: r.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{strings.squadLab.title}</h1>
        <p className="text-sm text-ink-muted">{strings.squadLab.intro}</p>
      </div>
      <SquadLabView
        dataVersion={meta?.data_version ?? 'unknown'}
        teams={teams}
        competitionCount={meta?.competitions.length ?? 1}
        initialLineup={lineup}
      />
    </div>
  );
}
