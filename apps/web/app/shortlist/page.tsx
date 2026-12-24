import { pickSpotlight } from '@/components/home/spotlight-picks';
import { ShortlistView } from '@/components/shortlist/ShortlistView';
import { fetchPlayerSearch, type PlayerSearchPage } from '@/lib/api';
import { displayName } from '@/lib/format';
import type { NewEntry } from '@/lib/storage/shortlist-store';

/** The same pool Home draws its spotlight from: enough rows that the top three scorers are in it. */
const STARTER_POOL = 12;
const STARTER_MIN_MINUTES = 900;

/**
 * The board is client state (browser storage). The server only fetches the three scorers that an
 * empty shortlist offers as a start; if the API is down the empty state simply has no offer.
 */
export default async function ShortlistPage() {
  const page = await fetchPlayerSearch({
    minMinutes: STARTER_MIN_MINUTES,
    sort: 'np_goals',
    dir: 'desc',
    page: 1,
    pageSize: STARTER_POOL,
  }).catch((): PlayerSearchPage | null => null);
  const starters: NewEntry[] = page
    ? pickSpotlight(page.items).map(({ row }) => ({
        player_id: row.player_id,
        comp_season: row.comp_season,
        name: displayName(row),
        team_name: row.team_name,
        position_group: row.position_group,
        minutes: row.minutes,
      }))
    : [];
  return <ShortlistView starters={starters} />;
}
