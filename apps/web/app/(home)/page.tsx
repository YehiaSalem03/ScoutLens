import { CaseStudyBand } from '@/components/home/CaseStudyBand';
import { buildHero } from '@/components/home/hero/hero-data';
import { HomeBoard } from '@/components/home/HomeBoard';
import { pickClassicMatch } from '@/components/home/classic-match';
import { ResultsTable } from '@/components/home/ResultsTable';
import { SearchBar } from '@/components/home/SearchBar';
import { pickSpotlight } from '@/components/home/spotlight-picks';
import { buildTourStops } from '@/components/tour/stops';
import { TourInvite } from '@/components/tour/TourInvite';
import { HalfwayDivider } from '@/components/ui/HalfwayDivider';
import { leagueStory } from '@/components/team/league-story';
import {
  fetchCaseStudy,
  fetchLeagueTable,
  fetchMatches,
  fetchMeta,
  fetchPitchCard,
  fetchPlayerSearch,
  type CaseStudyResult,
  type MatchSummary,
  type PlayerSearchPage,
} from '@/lib/api';
import { displayName } from '@/lib/format';
import { homeParamsCache, toSearchParams } from '@/lib/home-params';
import { strings } from '@/lib/strings';

/** Spotlight candidates: enough rows that the top three by goals are among them. */
const SPOTLIGHT_POOL = 12;
const SPOTLIGHT_MIN_MINUTES = 900;

/**
 * Home (server shell). Parses the URL, fetches page 1 for exactly that URL and hands it to the
 * client table: the first paint already has rows and the link is shareable. The board above the
 * search is built from the league table, the goals ranking, the match list and the case study, each
 * fetched on its own so one missing piece never blanks the page. If the API is down the page still
 * renders and the client table shows its own error state.
 */
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await homeParamsCache.parse(searchParams);
  const comp = params.comp ?? undefined;
  const [page, meta, table, goals, matches, caseStudy] = await Promise.all([
    fetchPlayerSearch(toSearchParams(params)).catch((): PlayerSearchPage | null => null),
    fetchMeta().catch(() => null),
    fetchLeagueTable(comp).catch(() => null),
    fetchPlayerSearch({
      comp,
      minMinutes: SPOTLIGHT_MIN_MINUTES,
      sort: 'np_goals',
      dir: 'desc',
      page: 1,
      pageSize: SPOTLIGHT_POOL,
    }).catch((): PlayerSearchPage | null => null),
    fetchMatches(comp).catch((): MatchSummary[] => []),
    fetchCaseStudy().catch((): CaseStudyResult | null => null),
  ]);
  const spotlight = goals ? pickSpotlight(goals.items) : [];
  const top = spotlight[0];
  // The live pitch draws the top scorer's own season, so it needs both of his cards.
  const [heroShots, heroPasses] = top
    ? await Promise.all([
        fetchPitchCard(top.row.player_id, 'shots', comp).catch(() => null),
        fetchPitchCard(top.row.player_id, 'passes', comp).catch(() => null),
      ])
    : [null, null];
  const hero =
    top && heroShots?.has_data
      ? buildHero({
          shots: heroShots.rows,
          passes: heroPasses?.has_data ? heroPasses.rows : [],
          matches,
          teamId: top.row.team_id,
          playerName: displayName(top.row),
        })
      : null;
  const compName = table
    ? [table.competition_name, table.season_name].filter(Boolean).join(' ') || null
    : null;
  const story = table ? leagueStory(table.rows) : null;
  const tourStops = buildTourStops({
    comp,
    hero: hero !== null,
    story,
    spotlight,
    rows: page?.items ?? [],
    hasStudy: !!caseStudy?.study,
  });
  return (
    <div>
      <HomeBoard
        compName={compName}
        comp={comp}
        story={story}
        spotlight={spotlight}
        match={pickClassicMatch(matches)}
        hero={hero}
        tour={<TourInvite stops={tourStops} />}
        caseStudy={caseStudy?.study ? <CaseStudyBand study={caseStudy.study} /> : null}
        counts={{
          players: meta?.age_coverage.players ?? null,
          teams: table?.rows.length ?? null,
          matches: meta?.competitions.reduce((sum, c) => sum + c.matches_ingested, 0) ?? null,
        }}
      />
      <div className="mx-auto max-w-7xl">
        <HalfwayDivider />
        <section aria-labelledby="home-search" className="space-y-5">
          <div>
            <h2 id="home-search" className="text-2xl">
              {strings.home.searchTitle}
            </h2>
            <p className="mt-1 max-w-prose text-base text-chalk-2">{strings.home.takeaway}</p>
          </div>
          <SearchBar />
          <ResultsTable dataVersion={meta?.data_version ?? 'unknown'} initialPage={page} />
        </section>
      </div>
    </div>
  );
}
