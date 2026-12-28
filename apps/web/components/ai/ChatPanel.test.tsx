import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type ChatResponse, type ChatStreamEvent } from '@/lib/api';
import { CHAT_KEY, chatStore } from '@/lib/storage/chat-store';
import { makeCard } from '@/test/factories';
import { ASK_CARD_EVENT, CHAT_TOGGLE_EVENT, askAboutCard } from './chat-events';
import { contextFromPath, defaultPersona, startersFor } from './chat-context';
import { ChatPanel } from './ChatPanel';
import { ToolTrace } from './ToolTrace';

const postChat = vi.fn();
const streamChat = vi.fn();
const fetchMeta = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  postChat: (...a: unknown[]) => postChat(...a),
  streamChat: (...a: unknown[]) => streamChat(...a),
  fetchMeta: () => fetchMeta(),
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
  streamChat.mockReset();
  fetchMeta.mockReset();
  // By default the stream never opens, so the panel asks the JSON route (the older tests' path).
  streamChat.mockRejectedValue(new ApiError('no stream', 404));
  fetchMeta.mockResolvedValue({ data_version: 'dv1' });
  chatStore.clear();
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

const refusal = (message: string) =>
  new ApiError(JSON.stringify({ statusCode: 429, message }), 429);

describe('limits and an AI that is off', () => {
  it("shows the API's sentence for a 429 and does not ask a second route", async () => {
    streamChat.mockRejectedValue(refusal('You have reached the limit. Try again tomorrow.'));
    await openAndAsk();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You have reached the limit. Try again tomorrow.',
    );
    expect(postChat).not.toHaveBeenCalled();
  });

  it('shows why there is no AI answer as text under it', async () => {
    postChat.mockResolvedValue(
      reply({
        insight_source: 'deterministic',
        available: false,
        reason: 'The AI has used its budget for today.',
        text: 'There is no answer to show.',
        facts: [],
        caveats: [],
        tools_used: [],
      }),
    );
    await openAndAsk();
    expect(await screen.findByTestId('chat-reason', {}, { timeout: 4000 })).toHaveTextContent(
      'The AI has used its budget for today.',
    );
  });

  it('says that questions leave the site', async () => {
    render(<ChatPanel />);
    openChat();
    expect(screen.getByText(/sent to an outside AI service/)).toBeInTheDocument();
  });
});

describe('contextFromPath', () => {
  it.each([
    ['/', { view: 'home' }],
    ['/players/7', { view: 'player', id: 7 }],
    ['/players/7/similar', { view: 'similar', id: 7 }],
    ['/players/7/report', { view: 'report', id: 7 }],
    ['/teams/901', { view: 'team', id: 901 }],
    ['/compare?ids=1,2', { view: 'compare', ids: [1, 2] }],
    ['/compare?ids=1,1,x,2,3,4&comp=9001_1', { view: 'compare', ids: [1, 2, 3] }],
    ['/compare', { view: 'compare' }],
    ['/squad-lab', { view: 'squad_lab' }],
    ['/matches/5/replay', { view: 'replay', id: 5 }],
    ['/matches', { view: 'replay' }],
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

type OnEvent = (e: ChatStreamEvent) => void;
const stepEvent = (n: number, tool: string, ok = true): ChatStreamEvent => ({
  type: 'step',
  n,
  tool,
  handle: ok ? `q${n}` : null,
  ok,
  note: 'x',
});

describe('ChatPanel streaming', () => {
  it('shows each step as it arrives, then the answer, and never asks the JSON route', async () => {
    let finish: () => void = () => undefined;
    streamChat.mockImplementation(
      (_h: unknown, _c: unknown, _p: unknown, _f: unknown, onEvent: OnEvent) =>
        new Promise<void>((resolve) => {
          onEvent({ type: 'start' });
          onEvent(stepEvent(1, 'rank_players'));
          onEvent(stepEvent(2, 'player_report', false));
          finish = () => {
            onEvent({ type: 'answer', response: reply() });
            resolve();
          };
        }),
    );
    await openAndAsk();
    const steps = await screen.findByTestId('chat-live-steps');
    expect(
      within(steps)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Ranking players', 'Reading a player report (no result)']);
    expect(screen.queryByTestId('chat-answer')).toBeNull();
    act(() => finish());
    const answer = await screen.findByTestId('chat-answer');
    expect(within(answer).getByText('1200').getAttribute('data-fact-id')).toBe('f2');
    expect(screen.queryByTestId('chat-live')).toBeNull();
    expect(postChat).not.toHaveBeenCalled();
  });

  it('types the answer out first and shows the badge and trace once it is complete', async () => {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }) as unknown as typeof window.matchMedia;
    try {
      streamChat.mockImplementation(
        async (_h: unknown, _c: unknown, _p: unknown, _f: unknown, onEvent: OnEvent) => {
          onEvent({ type: 'start' });
          onEvent({ type: 'answer', response: reply() });
        },
      );
      await openAndAsk();
      const typing = await screen.findByTestId('chat-answer');
      expect(typing.getAttribute('data-typing')).toBe('true');
      expect(within(typing).queryByTestId('ai-badge')).toBeNull();
      await waitFor(() =>
        expect(screen.getByTestId('chat-answer').dataset['typing']).toBeUndefined(),
      );
      const done = screen.getByTestId('chat-answer');
      expect(within(done).getByTestId('ai-badge')).toBeTruthy();
      expect(within(done).getByTestId('tool-trace')).toBeTruthy();
    } finally {
      // @ts-expect-error jsdom has no matchMedia; remove the stub again
      delete window.matchMedia;
    }
  });

  it('Stop cancels the request and says so, without asking the JSON route', async () => {
    streamChat.mockImplementation(
      (_h: unknown, _c: unknown, _p: unknown, _f: unknown, onEvent: OnEvent, signal: AbortSignal) =>
        new Promise<void>((_resolve, reject) => {
          onEvent({ type: 'start' });
          signal.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')));
        }),
    );
    const user = await openAndAsk();
    await user.click(await screen.findByRole('button', { name: 'Stop' }));
    expect(await screen.findByTestId('chat-stopped')).toBeTruthy();
    expect(postChat).not.toHaveBeenCalled();
    expect(screen.queryByTestId('chat-answer')).toBeNull();
    expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy();
  });

  it('does not run the turn a second time when the stream fails after it started', async () => {
    streamChat.mockImplementation(
      async (_h: unknown, _c: unknown, _p: unknown, _f: unknown, onEvent: OnEvent) => {
        onEvent({ type: 'start' });
        throw new Error('connection dropped');
      },
    );
    await openAndAsk();
    expect((await screen.findByRole('alert')).textContent).toContain('could not be reached');
    expect(postChat).not.toHaveBeenCalled();
  });

  it('falls back to the JSON route when the stream never opens', async () => {
    postChat.mockResolvedValue(reply());
    await openAndAsk();
    await screen.findByTestId('chat-answer');
    expect(streamChat).toHaveBeenCalledTimes(1);
    expect(postChat).toHaveBeenCalledTimes(1);
  });
});

describe('ChatPanel history', () => {
  const answerStream = () =>
    streamChat.mockImplementation(
      async (_h: unknown, _c: unknown, _p: unknown, _f: unknown, onEvent: OnEvent) => {
        onEvent({ type: 'start' });
        onEvent({ type: 'answer', response: reply({ cards: [makeCard({ id: 'c1' })] }) });
      },
    );

  it('keeps the conversation across a reload, without its cards, and Clear forgets it', async () => {
    answerStream();
    await openAndAsk();
    await screen.findByTestId('chat-answer');
    cleanup();
    expect(window.sessionStorage.getItem(CHAT_KEY)).not.toBeNull();

    const user = userEvent.setup();
    render(<ChatPanel />);
    openChat();
    const answer = await screen.findByTestId('chat-answer');
    expect(within(answer).getByText('1200').getAttribute('data-fact-id')).toBe('f2');
    expect(within(answer).queryByRole('heading')).toBeNull();
    expect(screen.getByText('How much has Alex played?')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'New chat' }));
    expect(screen.queryByTestId('chat-answer')).toBeNull();
    expect(window.sessionStorage.getItem(CHAT_KEY)).toBeNull();
  });

  it('says when an answer is from an earlier data build', async () => {
    answerStream();
    await openAndAsk();
    await screen.findByTestId('chat-answer');
    expect(screen.queryByTestId('chat-earlier-build')).toBeNull();
    cleanup();

    fetchMeta.mockResolvedValue({ data_version: 'dv2' });
    render(<ChatPanel />);
    openChat();
    expect(await screen.findByTestId('chat-earlier-build')).toHaveTextContent(
      'From an earlier data build',
    );
  });

  it('starts empty when the saved conversation is unreadable', async () => {
    window.sessionStorage.setItem(CHAT_KEY, '{"version":1,"turns":[{"role":"robot"}]}');
    render(<ChatPanel />);
    openChat();
    expect(screen.queryByTestId('chat-answer')).toBeNull();
    expect(screen.getByTestId('chat-starters')).toBeTruthy();
  });

  it('shows the memory-only banner when the browser blocks storage, and still works', async () => {
    const blocked = vi.spyOn(chatStore, 'persistent', 'get').mockReturnValue(false);
    try {
      render(<ChatPanel />);
      openChat();
      expect(await screen.findByTestId('chat-storage-banner')).toBeTruthy();
      expect(screen.getByTestId('chat-starters')).toBeTruthy();
    } finally {
      blocked.mockRestore();
    }
  });
});

describe('ChatPanel on match and compare pages', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('sends the match id from a match page', async () => {
    pathname = '/matches/55/replay';
    postChat.mockResolvedValue(reply());
    await openAndAsk('What happened in this match?');
    await screen.findByTestId('chat-answer');
    expect(postChat.mock.calls[0]?.[1]).toEqual({ view: 'replay', id: 55 });
    expect(postChat.mock.calls[0]?.[2]).toBe('match');
  });

  it("sends the compare page's players, read from the address as it is when asked", async () => {
    pathname = '/compare';
    postChat.mockResolvedValue(reply());
    const user = userEvent.setup();
    render(<ChatPanel />);
    openChat();
    window.history.replaceState(null, '', '/compare?ids=11,12');
    await user.type(screen.getByLabelText('Your question'), 'Which of these players?');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByTestId('chat-answer');
    expect(postChat.mock.calls[0]?.[1]).toEqual({ view: 'compare', ids: [11, 12] });
  });

  it('closes the sheet when a link in it leads to another page', async () => {
    const { rerender } = render(<ChatPanel />);
    openChat();
    expect(screen.getByRole('dialog', { name: 'Scout Desk' })).toBeTruthy();
    pathname = '/teams/901';
    rerender(<ChatPanel />);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('ChatPanel waiting', () => {
  it('says it is writing once the lookups are done, and looking up again if it goes back', async () => {
    let emit: OnEvent = () => undefined;
    streamChat.mockImplementation(
      (_h: unknown, _c: unknown, _p: unknown, _f: unknown, onEvent: OnEvent) => {
        emit = onEvent;
        onEvent({ type: 'start' });
        return new Promise<void>(() => undefined);
      },
    );
    await openAndAsk();
    const live = await screen.findByTestId('chat-live');
    expect(live).toHaveTextContent('Looking it up');
    act(() => emit({ type: 'writing' }));
    expect(live).toHaveTextContent('Writing the answer');
    act(() => emit(stepEvent(1, 'find_matches')));
    expect(live).toHaveTextContent('Looking it up');
    expect(live).toHaveTextContent('Checking matches');
  });

  it('says sorry when a step takes long, until something new happens', async () => {
    let emit: OnEvent = () => undefined;
    streamChat.mockImplementation(
      (_h: unknown, _c: unknown, _p: unknown, _f: unknown, onEvent: OnEvent) => {
        emit = onEvent;
        onEvent({ type: 'start' });
        return new Promise<void>(() => undefined);
      },
    );
    await openAndAsk();
    const live = await screen.findByTestId('chat-live');
    vi.useFakeTimers();
    try {
      act(() => emit({ type: 'writing' }));
      act(() => vi.advanceTimersByTime(7_000));
      expect(live).not.toHaveTextContent('taking longer');
      act(() => vi.advanceTimersByTime(1_000));
      expect(live).toHaveTextContent('taking longer than expected');
      act(() => emit(stepEvent(1, 'find_matches')));
      expect(live).not.toHaveTextContent('taking longer');
    } finally {
      vi.useRealTimers();
    }
  });
});
