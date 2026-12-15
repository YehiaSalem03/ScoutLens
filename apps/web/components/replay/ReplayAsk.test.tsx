import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { ASK_CARD_EVENT } from '@/components/ai/chat-events';
import { ReplayAsk, ReplayMatchProvider } from './ReplayAsk';

describe('ReplayAsk', () => {
  const heard: CustomEvent[] = [];
  const listen = (e: Event) => heard.push(e as CustomEvent);
  afterEach(() => {
    window.removeEventListener(ASK_CARD_EVENT, listen);
    heard.length = 0;
  });

  it('asks about the panel with the match as its scope', async () => {
    window.addEventListener(ASK_CARD_EVENT, listen);
    const user = userEvent.setup();
    render(
      <ReplayMatchProvider matchId={77}>
        <ReplayAsk cardId="replay_players" title="Player stats" />
      </ReplayMatchProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Options for Player stats' }));
    await user.click(screen.getByRole('menuitem', { name: 'Ask Scout Desk about this' }));
    expect(heard).toHaveLength(1);
    expect(heard[0]?.detail).toEqual({
      card_id: 'replay_players',
      title: 'Player stats',
      scope: { view: 'match', id: 77 },
    });
  });

  it('leaves the scope to the page when there is no match', async () => {
    window.addEventListener(ASK_CARD_EVENT, listen);
    const user = userEvent.setup();
    render(<ReplayAsk cardId="replay_feed" title="Events" />);
    await user.click(screen.getByRole('button', { name: 'Options for Events' }));
    await user.click(screen.getByRole('menuitem'));
    expect(heard[0]?.detail).toEqual({ card_id: 'replay_feed', title: 'Events' });
  });
});
