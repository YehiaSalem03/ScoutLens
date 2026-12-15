import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatResponse } from '@/lib/api';
import { makeCard } from '@/test/factories';
import { ASK_CARD_EVENT, CHAT_TOGGLE_EVENT, askAboutCard } from './chat-events';
import { ChatPanel, contextFromPath, defaultPersona, startersFor } from './ChatPanel';
import { ToolTrace } from './ToolTrace';

const postChat = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  postChat: (...a: unknown[]) => postChat(...a),
}));
let pathname: string | null = '/players/7';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

function reply(over: Partial<ChatResponse> = {}): ChatResponse {
  return {
    insight_source: 'ai',
    kind: 'data',
    insight_basis: 'Written by AI from tool results.',
    text: 'Alex Example played 1200 minutes.',
    template: '{f1} played {f2} minutes.',
    facts: [
      {
        id: 'f1',
        kind: 'player',
        display: 'Alex Example',
        card_ref: null,
        field: 'q1 / player.name',
      },
      {
        id: 'f2',
        kind: 'number',
        display: '1200',
        card_ref: null,
        field: 'q1 / search_players / rows[0].minutes',
      },
    ],
    caveats: ['Showing the first 5 of 9 rows of search_players.'],
    available: true,
    reason: null,
    evidenced: true,
    tools_used: [{ tool: 'search_players', handle: 'q1', ok: true, note: 'Searched players' }],
    cards: [],
    rounds: 2,
    follow_ups: [],
    ...over,
  };
}

function openChat() {
  act(() => {
    window.dispatchEvent(new Event(CHAT_TOGGLE_EVENT));
  });
}

beforeEach(() => {
  postChat.mockReset();
  pathname = '/players/7';
});

async function openAndAsk(question = 'How much has Alex played?') {
  const user = userEvent.setup();
  render(<ChatPanel />);
  openChat();
  await user.type(screen.getByLabelText('Your question'), question);
  await user.click(screen.getByRole('button', { name: 'Send' }));
  return user;
}

describe('contextFromPath', () => {
  it.each([
    ['/', { view: 'home' }],
    ['/players/7', { view: 'player', id: 7 }],
    ['/players/7/similar', { view: 'similar', id: 7 }],
    ['/players/7/report', { view: 'report', id: 7 }],
    ['/teams/901', { view: 'team', id: 901 }],
    ['/compare?ids=1,2', { view: 'compare' }],
    ['/squad-lab', { view: 'squad_lab' }],
    ['/matches/5/replay', { view: 'replay' }],
  ])('%s', (path, expected) => {
    expect(contextFromPath(path)).toEqual(expected);
  });
  it('is undefined for an unknown page or no path', () => {
    expect(contextFromPath('/nowhere')).toBeUndefined();
    expect(contextFromPath(null)).toBeUndefined();
  });
});

describe('ChatPanel', () => {
  it('opens on demand and closes with Escape', async () => {
    const user = userEvent.setup();
    render(<ChatPanel />);
    expect(screen.queryByRole('dialog')).toBeNull();
    openChat();
    expect(screen.getByRole('dialog', { name: 'Scout Desk' })).toBeTruthy();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('sends the question with the page context and renders AI text with hoverable evidence and the tool trace', async () => {
    postChat.mockResolvedValue(reply());
    await openAndAsk();
    await waitFor(() => expect(screen.getByTestId('chat-answer')).toBeTruthy());
    expect(postChat).toHaveBeenCalledWith(
      [{ role: 'user', content: 'How much has Alex played?' }],
      { view: 'player', id: 7 },
      'scouting',
      undefined,
    );
    const answer = screen.getByTestId('chat-answer');
    const value = within(answer).getByText('1200');
    expect(value.getAttribute('data-fact-id')).toBe('f2');
    expect(value.getAttribute('title')).toContain('rows[0].minutes');
    expect(within(answer).getByTestId('ai-text').className).toContain('text-chalk-2');
    expect(within(answer).getByTestId('ai-badge').getAttribute('data-kind')).toBe('evidenced');
    expect(
      within(answer).getByText('Showing the first 5 of 9 rows of search_players.'),
    ).toBeTruthy();
    expect(within(answer).getByTestId('tool-trace').textContent).toContain('search_players');
  });

  it('shows a computed notice with its reason when the AI is off, never AI styling', async () => {
    postChat.mockResolvedValue(
      reply({
        insight_source: 'deterministic',
        text: 'The AI analyst is not available right now.',
        template: 'The AI analyst is not available right now.',
        facts: [],
        available: false,
        reason: 'No AI provider is configured.',
        evidenced: false,
        tools_used: [],
        caveats: [],
      }),
    );
    await openAndAsk();
    const answer = await screen.findByTestId('chat-answer');
    expect(within(answer).queryByTestId('ai-text')).toBeNull();
    const badge = within(answer).getByTestId('ai-badge');
    expect(badge.getAttribute('data-kind')).toBe('computed');
    expect(badge.getAttribute('title')).toContain('No AI provider is configured.');
    expect(within(answer).queryByTestId('tool-trace')).toBeNull();
  });

  it('draws a card the agent emitted', async () => {
    postChat.mockResolvedValue(
      reply({ cards: [makeCard({ id: 'search_players', title: 'Player search' })] }),
    );
    await openAndAsk();
    const answer = await screen.findByTestId('chat-answer');
    expect(within(answer).getByRole('heading', { name: 'Player search' })).toBeTruthy();
  });

  it('resends at most six messages and a failure leaves the conversation intact with an alert', async () => {
    postChat.mockResolvedValue(reply());
    const user = await openAndAsk('one');
    await screen.findByTestId('chat-answer');
    for (const [i, q] of ['two', 'three', 'four'].entries()) {
      await user.type(screen.getByLabelText('Your question'), q);
      await user.click(screen.getByRole('button', { name: 'Send' }));
      await waitFor(() => expect(postChat).toHaveBeenCalledTimes(i + 2));
    }
    const lastCall = postChat.mock.calls.at(-1)?.[0] as unknown[];
    expect(lastCall.length).toBeLessThanOrEqual(6);
    postChat.mockRejectedValueOnce(new Error('down'));
    await user.type(screen.getByLabelText('Your question'), 'again');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toContain('could not be reached');
    expect(screen.getAllByTestId('chat-answer').length).toBeGreaterThan(0);
  });

  it('limits a question to 500 characters in the input', async () => {
    render(<ChatPanel />);
    openChat();
    expect(screen.getByLabelText('Your question').getAttribute('maxlength')).toBe('500');
  });
});

describe('defaultPersona', () => {
  it('suggests opposition on a team page, match on a match page and scouting elsewhere', () => {
    expect(defaultPersona({ view: 'team', id: 1 })).toBe('opposition');
    expect(defaultPersona({ view: 'replay' })).toBe('match');
    expect(defaultPersona({ view: 'player', id: 1 })).toBe('scouting');
    expect(defaultPersona(undefined)).toBe('scouting');
  });
});

describe('ChatPanel placement and focus', () => {
  it('has no floating button, and gives focus back to what opened it', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">Opener</button>
        <ChatPanel />
      </>,
    );
    expect(screen.queryByRole('button', { name: 'Ask Scout Desk' })).toBeNull();
    const opener = screen.getByRole('button', { name: 'Opener' });
    opener.focus();
    openChat();
    await waitFor(() => expect(screen.getByLabelText('Your question')).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(opener).toHaveFocus();
  });

  it('docks in place at 1280px and up, and is a sheet over the page below that', () => {
    const match = (matches: boolean) =>
      vi.fn().mockReturnValue({
        matches,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      });
    vi.stubGlobal('matchMedia', match(true));
    window.matchMedia = match(true) as unknown as typeof window.matchMedia;
    const { container, unmount } = render(<ChatPanel />);
    openChat();
    const docked = screen.getByRole('dialog', { name: 'Scout Desk' });
    expect(docked.getAttribute('data-variant')).toBe('dock');
    expect(container.contains(docked)).toBe(true);
    expect(docked.hasAttribute('data-scoutlens-modal')).toBe(false);
    unmount();
    window.matchMedia = match(false) as unknown as typeof window.matchMedia;
    const sheet = render(<ChatPanel />);
    openChat();
    const over = screen.getByRole('dialog', { name: 'Scout Desk' });
    expect(over.getAttribute('data-variant')).toBe('sheet');
    expect(sheet.container.contains(over)).toBe(false);
    vi.unstubAllGlobals();
    // @ts-expect-error jsdom has no matchMedia; remove the stub again
    delete window.matchMedia;
  });
});

describe('startersFor', () => {
  it('asks about this player or this team on those pages, and uses the persona otherwise', () => {
    expect(startersFor({ view: 'player', id: 7 }, 'scouting', false)[0]).toBe(
      'How is this player doing this season?',
    );
    expect(startersFor({ view: 'team', id: 9 }, 'opposition', false)[0]).toBe(
      'How are this team doing this season?',
    );
    expect(startersFor({ view: 'team', id: 9 }, 'season', true)[0]).toBe(
      'How did Leicester City do this season?',
    );
    expect(startersFor({ view: 'home' }, 'scouting', false)[0]).toBe(
      'Who are the best strikers by goals per 90?',
    );
  });
});

describe('ChatPanel personas and follow-ups', () => {
  it('shows persona chips with the page default pressed, and starter questions for that persona', async () => {
    pathname = '/teams/901';
    render(<ChatPanel />);
    openChat();
    expect(screen.getByRole('button', { name: 'Opposition' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByRole('button', { name: 'Scouting' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    const starters = within(screen.getByTestId('chat-starters')).getAllByRole('button');
    expect(starters).toHaveLength(3);
    expect(starters[0]?.textContent).toBe('How are this team doing this season?');
  });

  it('switching persona changes the starters and is sent with the question', async () => {
    postChat.mockResolvedValue(reply());
    const user = userEvent.setup();
    render(<ChatPanel />);
    openChat();
    await user.click(screen.getByRole('button', { name: 'Season' }));
    const starters = within(screen.getByTestId('chat-starters')).getAllByRole('button');
    expect(starters[1]?.textContent).toBe('How did Aston Villa do this season?');
    await user.click(starters[1] as HTMLElement);
    await waitFor(() => expect(postChat).toHaveBeenCalledTimes(1));
    expect(postChat).toHaveBeenCalledWith(
      [{ role: 'user', content: 'How did Aston Villa do this season?' }],
      { view: 'player', id: 7 },
      'season',
      undefined,
    );
  });

  it('renders the follow-ups under the latest answer and sends one on click', async () => {
    postChat.mockResolvedValueOnce(
      reply({ follow_ups: ['Who plays like Alex Example?', 'How is Alex Example playing?'] }),
    );
    const user = await openAndAsk();
    const box = await screen.findByTestId('chat-follow-ups');
    expect(
      within(box)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Who plays like Alex Example?', 'How is Alex Example playing?']);
    postChat.mockResolvedValueOnce(reply({ follow_ups: [] }));
    await user.click(within(box).getByRole('button', { name: 'Who plays like Alex Example?' }));
    await waitFor(() => expect(postChat).toHaveBeenCalledTimes(2));
    const sent = postChat.mock.calls[1]?.[0] as Array<{ role: string; content: string }>;
    expect(sent.at(-1)).toEqual({ role: 'user', content: 'Who plays like Alex Example?' });
    await waitFor(() => expect(screen.queryByTestId('chat-follow-ups')).toBeNull());
  });

  it('shows no follow-up block when the answer has none', async () => {
    postChat.mockResolvedValue(reply());
    await openAndAsk();
    await screen.findByTestId('chat-answer');
    expect(screen.queryByTestId('chat-follow-ups')).toBeNull();
  });
});

describe('ToolTrace', () => {
  it('lists each call with its outcome and renders nothing when none were made', () => {
    const { container, rerender } = render(
      <ToolTrace
        tools={[{ tool: 'emit_chart', handle: null, ok: false, note: 'Call a data tool first.' }]}
      />,
    );
    expect(container.textContent).toContain('emit_chart');
    expect(container.textContent).toContain('failed');
    rerender(<ToolTrace tools={[]} />);
    expect(container.textContent).toBe('');
  });
});

describe('Ask Scout Desk about this', () => {
  const detail = {
    card_id: 'gd_bridge',
    title: 'Goal difference bridge',
    scope: { view: 'team' as const, id: 901, comp: '9001_1' },
  };

  it('opens the chat with an About chip and a seeded question', async () => {
    render(<ChatPanel />);
    act(() => askAboutCard(detail));
    expect(await screen.findByTestId('chat-focus')).toHaveTextContent(
      'About: Goal difference bridge',
    );
    expect(screen.getByLabelText('Your question')).toHaveValue('Explain this card');
  });

  it('sends the focus on every turn, so follow-ups keep the card', async () => {
    postChat.mockResolvedValue(reply({ follow_ups: ['And the second half?'] }));
    const user = userEvent.setup();
    render(<ChatPanel />);
    act(() => {
      window.dispatchEvent(new CustomEvent(ASK_CARD_EVENT, { detail }));
    });
    await user.click(await screen.findByRole('button', { name: 'Send' }));
    await waitFor(() => expect(postChat).toHaveBeenCalledTimes(1));
    const focus = { card_id: 'gd_bridge', title: 'Goal difference bridge', scope: detail.scope };
    expect(postChat.mock.calls[0]?.[3]).toEqual(focus);
    await user.click(await screen.findByRole('button', { name: 'And the second half?' }));
    await waitFor(() => expect(postChat).toHaveBeenCalledTimes(2));
    expect(postChat.mock.calls[1]?.[3]).toEqual(focus);
  });

  it('falls back to the page when the card has no scope, and the chip can be removed', async () => {
    postChat.mockResolvedValue(reply());
    const user = userEvent.setup();
    render(<ChatPanel />);
    act(() => askAboutCard({ card_id: 'form_trend', title: 'Form' }));
    await user.click(await screen.findByRole('button', { name: 'Send' }));
    await waitFor(() => expect(postChat).toHaveBeenCalledTimes(1));
    expect(postChat.mock.calls[0]?.[3]).toEqual({
      card_id: 'form_trend',
      title: 'Form',
      scope: { view: 'player', id: 7 },
    });
    await user.click(screen.getByRole('button', { name: 'Stop asking about Form' }));
    expect(screen.queryByTestId('chat-focus')).toBeNull();
  });

  it('labels a general-football answer as not from the data', async () => {
    postChat.mockResolvedValue(
      reply({
        kind: 'general',
        text: 'A false nine is a striker who drops deep.',
        template: 'A false nine is a striker who drops deep.',
        facts: [],
        insight_basis: 'General football knowledge, not from the data.',
      }),
    );
    await openAndAsk('What is a false 9?');
    expect(await screen.findByTestId('ai-badge')).toHaveTextContent(
      'General football knowledge, not from the data',
    );
  });
});
