import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatResponse } from '@/lib/api';
import { makeCard } from '@/test/factories';
import { ChatDrawer, contextFromPath, defaultPersona } from './ChatDrawer';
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

beforeEach(() => {
  postChat.mockReset();
  pathname = '/players/7';
});

async function openAndAsk(question = 'How much has Alex played?') {
  const user = userEvent.setup();
  render(<ChatDrawer />);
  await user.click(screen.getByRole('button', { name: 'Ask Scout Desk' }));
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

describe('ChatDrawer', () => {
  it('opens on demand and closes with Escape', async () => {
    const user = userEvent.setup();
    render(<ChatDrawer />);
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Ask Scout Desk' }));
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
    );
    const answer = screen.getByTestId('chat-answer');
    const value = within(answer).getByText('1200');
    expect(value.getAttribute('data-fact-id')).toBe('f2');
    expect(value.getAttribute('title')).toContain('rows[0].minutes');
    expect(within(answer).getByTestId('ai-text').className).toContain('text-ai-accent');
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
    const user = userEvent.setup();
    render(<ChatDrawer />);
    await user.click(screen.getByRole('button', { name: 'Ask Scout Desk' }));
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

describe('ChatDrawer personas and follow-ups', () => {
  it('shows persona chips with the page default pressed, and starter questions for that persona', async () => {
    pathname = '/teams/901';
    const user = userEvent.setup();
    render(<ChatDrawer />);
    await user.click(screen.getByRole('button', { name: 'Ask Scout Desk' }));
    expect(screen.getByRole('button', { name: 'Opposition' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByRole('button', { name: 'Scouting' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    const starters = within(screen.getByTestId('chat-starters')).getAllByRole('button');
    expect(starters).toHaveLength(3);
    expect(starters[0]?.textContent).toBe('How is the league leader doing?');
  });

  it('switching persona changes the starters and is sent with the question', async () => {
    postChat.mockResolvedValue(reply());
    const user = userEvent.setup();
    render(<ChatDrawer />);
    await user.click(screen.getByRole('button', { name: 'Ask Scout Desk' }));
    await user.click(screen.getByRole('button', { name: 'Season' }));
    const starters = within(screen.getByTestId('chat-starters')).getAllByRole('button');
    expect(starters[1]?.textContent).toBe('Which team left the most points on the table?');
    await user.click(starters[1] as HTMLElement);
    await waitFor(() => expect(postChat).toHaveBeenCalledTimes(1));
    expect(postChat).toHaveBeenCalledWith(
      [{ role: 'user', content: 'Which team left the most points on the table?' }],
      { view: 'player', id: 7 },
      'season',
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
