import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AskBlock } from './AskBlock';

const postChat = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  postChat: (...a: unknown[]) => postChat(...a),
}));

beforeEach(() => {
  postChat.mockReset();
});

describe('AskBlock', () => {
  it('offers starters about this player and answers inline', async () => {
    postChat.mockResolvedValue({
      text: 'He is strongest on chance creation.',
      template: '',
      facts: [],
      insight_source: 'deterministic',
      evidenced: false,
      caveats: ['Small sample.'],
      cards: [],
      tools_used: [],
    });
    render(<AskBlock playerId={7} />);
    const starters = screen.getByRole('list', { name: 'Starter questions' });
    expect(starters.querySelectorAll('button')).toHaveLength(3);
    await userEvent.click(screen.getByRole('button', { name: 'Where is this player weakest?' }));
    await waitFor(() =>
      expect(screen.getByTestId('ask-answer')).toHaveTextContent(
        'He is strongest on chance creation.',
      ),
    );
    // The request carries the player id so "this player" resolves.
    expect(postChat).toHaveBeenCalledWith(
      [{ role: 'user', content: 'Where is this player weakest?' }],
      { view: 'player', id: 7 },
      'scouting',
    );
    expect(screen.getByText('Small sample.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue in Scout Desk' })).toBeInTheDocument();
  });

  it('says so when the analyst cannot be reached', async () => {
    postChat.mockImplementation(() => Promise.reject(new Error('down')));
    render(<AskBlock playerId={7} />);
    await userEvent.click(
      screen.getByRole('button', { name: 'How is this player doing this season?' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be reached');
  });
});
