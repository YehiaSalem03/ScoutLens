import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCard } from '@/test/factories';
import { readRatings, RatingVisual } from './RatingCard';

/** jsdom has no IntersectionObserver; nothing here scrolls into view. */
class IdleObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
beforeEach(() => vi.stubGlobal('IntersectionObserver', IdleObserver));
afterEach(() => vi.unstubAllGlobals());

const stat = (
  group: string,
  part: string,
  id: string,
  label: string,
  weight: number,
  percentile: number | null,
  polarity = 'higher_better',
) => ({ rating_group: group, part_id: part, metric_id: id, label, weight, percentile, polarity });

const kpi = (group: string, label: string, score: number, rank: number, pool: string) => ({
  rating_group: group,
  label,
  score,
  rank,
  pool_label: pool,
  parts: [] as unknown[],
});

const centreBack = makeCard({
  id: 'rating',
  type: 'table',
  kpis: [
    {
      ...kpi('CB', 'Centre-back', 71.6, 4, '62 centre-backs'),
      parts: [
        { id: 'defending', label: 'Defending', score: 76 },
        { id: 'on_ball', label: 'On the ball', score: 52 },
      ],
    },
  ],
  rows: [
    stat('CB', 'defending', 'dribbled_past', 'Dribbled past', 2, 40, 'lower_better'),
    stat('CB', 'defending', 'interceptions', 'Interceptions', 4, 90),
    stat('CB', 'on_ball', 'progressive_passes', 'Progressive passes', 4, null),
  ],
});

describe('RatingVisual', () => {
  it('shows the score, the rank and pool, and the two parts above the score', () => {
    render(<RatingVisual card={centreBack} />);
    const card = screen.getByTestId('rating');
    expect(card).toHaveTextContent('72out of 100');
    expect(card).toHaveTextContent('Ranked 4th, compared with 62 centre-backs');
    const defending = screen.getByRole('meter', { name: 'Defending' });
    // A part is a score, so it is never read out as a percentile.
    expect(defending).toHaveAttribute('aria-valuetext', '76 of 100');
    expect(screen.getByRole('meter', { name: 'On the ball' })).toBeInTheDocument();
    expect(
      defending.compareDocumentPosition(screen.getByText('out of 100')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('lists the stats by weight within each part and says where fewer is better', () => {
    render(<RatingVisual card={centreBack} />);
    const rows = within(screen.getByRole('list', { name: 'Defending' })).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/Interceptions.*Weight 4/),
      expect.stringMatching(/Dribbled past \(fewer is better\).*Weight 2/),
    ]);
    expect(screen.getByRole('img', { name: 'Progressive passes: n/a' })).toBeInTheDocument();
  });

  it('gives a player between roles both ranks, with the second group behind a toggle', () => {
    render(
      <RatingVisual
        card={makeCard({
          id: 'rating',
          type: 'table',
          kpis: [
            kpi('MID6', 'Holding midfielder (6)', 65, 3, '36 holding midfielders'),
            kpi('MID8', 'Box-to-box or playmaker (8)', 55, 12, '32 box-to-box midfielders'),
          ],
          rows: [
            stat('MID6', 'overall', 'tackles_won', 'Tackles won', 4, 70),
            stat('MID8', 'overall', 'xa', 'xA', 3, 50),
          ],
        })}
      />,
    );
    expect(screen.getByText('Ranked 3rd, compared with 36 holding midfielders')).toBeVisible();
    expect(screen.getByText('Ranked 12th, compared with 32 box-to-box midfielders')).toBeVisible();
    const more = screen.getByText('Show the stats for Box-to-box or playmaker (8)');
    expect(more.closest('details')).not.toHaveAttribute('open');
    expect(screen.queryByRole('list', { name: 'Defending' })).toBeNull();
  });

  it('drops a rating with no score rather than drawing it empty', () => {
    expect(readRatings(makeCard({ kpis: [{ rating_group: 'CB' }] }))).toEqual([]);
  });
});
