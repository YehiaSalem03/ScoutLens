import { ShortlistView } from '@/components/shortlist/ShortlistView';

/** The board is entirely client state (browser storage), so the route is only a shell. */
export default function ShortlistPage() {
  return <ShortlistView />;
}
