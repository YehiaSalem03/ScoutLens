import { redirect } from 'next/navigation';
import { SquadLabView, type ExampleSwap } from '@/components/squad-lab/SquadLabView';
import {
  fetchLeagueTable,
  fetchLineup,
  fetchMeta,
  fetchPlayerSearch,
  type SquadLineup,
} from '@/lib/api';
import { displayName } from '@/lib/format';
import { squadLabParamsCache } from '@/lib/squad-lab-params';
import { ShareButton } from '@/components/ui/ShareButton';
import { strings } from '@/lib/strings';

/** The example swap brings in a scorer from another team, so the pool only needs a few rows. */
const EXAMPLE_POOL = 8;
const EXAMPLE_MIN_MINUTES = 900;
const EXAMPLE_GROUPS = ['ST', 'AM_W'] as const;

/**
 * A sample swap for `?example=1`: the top scorer from outside this team, to come in for the
 * team's own striker (or winger). Null when the lineup has nobody to replace or the search fails,
 * and the lab then opens as normal.
 */
async function exampleSwap(
  lineup: SquadLineup,
  comp: string | undefined,
): Promise<ExampleSwap | null> {
  const target = EXAMPLE_GROUPS.flatMap((g) =>
    lineup.slots.filter((s) => s.player && s.position_group === g),
  )[0];
  if (!target) return null;
  const page = await fetchPlayerSearch({
    comp,
    pos: target.position_group as (typeof EXAMPLE_GROUPS)[number],
    minMinutes: EXAMPLE_MIN_MINUTES,
    sort: 'np_goals',
    dir: 'desc',
    page: 1,
    pageSize: EXAMPLE_POOL,
  }).catch(() => null);
  const pick = page?.items.find((p) => p.team_id !== lineup.team_id);
  if (!pick) return null;
  return {
    slotId: target.slot_id,
    entry: {
      player_id: pick.player_id,
      comp_season: pick.comp_season,
      name: displayName(pick),
      team_name: pick.team_name,
      position_group: pick.position_group,
      minutes: pick.minutes,
    },
  };
}

/**
 * Squad lab (server shell). Reads `?team=&comp=&example=`, lists the teams of the default
 * competition for the picker and, when a team is chosen, fetches its lineup so the first paint has
 * the formation. `?example=1` with no team opens on the league leader's lab. Any failure degrades
 * to the client view, which has its own states.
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
  const leader = table?.rows[0];
  if (params.example && params.team === null && leader) {
    redirect(`/squad-lab?team=${leader.team_id}&example=1${comp ? `&comp=${comp}` : ''}`);
  }
  const example = params.example && lineup ? await exampleSwap(lineup, comp) : null;
  const teams = (table?.rows ?? [])
    .map((r) => ({ team_id: r.team_id, name: r.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl">{strings.squadLab.title}</h1>
          <ShareButton />
        </div>
        <p className="mt-1 max-w-prose text-base text-chalk-2">{strings.squadLab.intro}</p>
      </div>
      <SquadLabView
        dataVersion={meta?.data_version ?? 'unknown'}
        teams={teams}
        competitionCount={meta?.competitions.length ?? 1}
        initialLineup={lineup}
        example={example}
      />
    </div>
  );
}
