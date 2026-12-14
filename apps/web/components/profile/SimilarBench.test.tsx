import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeCard } from '@/test/factories';
import { SimilarBench } from './SimilarBench';

const card = makeCard({
  id: 'similar_preview',
  title: 'Similar players',
  type: 'table',
  rows: [
    {
      player_id: 22,
      comp_season: '2/27',
      name: 'Bo Winger',
      nickname: 'Bo',
      team_name: 'B FC',
      position: 'Poacher',
      score: 0.91,
    },
    { name: 'No id' },
  ],
});

describe('SimilarBench', () => {
  it('links every row to that player and shows what people call them', () => {
    render(<SimilarBench card={card} />);
    const link = screen.getByRole('link', { name: /Bo/ });
    expect(link).toHaveAttribute('href', '/players/22?comp=2%2F27');
    expect(link).toHaveTextContent('B FC, Poacher');
    expect(link).toHaveTextContent('91% similar');
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });
});
