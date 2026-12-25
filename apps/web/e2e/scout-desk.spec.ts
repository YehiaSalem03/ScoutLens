/**
 * The Scout Desk panel against the built app. The chat's replies are made up here and fed to the
 * page one event at a time, so each waiting state can be held and looked at, and no model is ever
 * called. Everything around them (pages, names, ids) is the real app on the fixture database.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hydrated } from './hydration';

const PLAYER = 90110;
const OTHER = 90101;
const TEAM = 901;

interface Chat {
  asked: Array<{ context?: unknown; persona?: string }>;
  refuse: string | null;
  emit: (event: unknown) => void;
  end: () => void;
}
declare global {
  interface Window {
    __chat: Chat;
  }
}

/** Stands in for the chat stream; every other request goes through. */
async function mockChat(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    let stream: ReadableStreamDefaultController<Uint8Array> | null = null;
    const chat: Chat = {
      asked: [],
      refuse: null,
      emit: (event) => stream?.enqueue(new TextEncoder().encode(`${JSON.stringify(event)}\n`)),
      end: () => stream?.close(),
    };
    window.__chat = chat;
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.includes('/ai/chat/stream')) return real(input, init);
      chat.asked.push(JSON.parse(String(init?.body)) as Chat['asked'][number]);
      if (chat.refuse)
        return Promise.resolve(
          new Response(JSON.stringify({ message: chat.refuse }), { status: 429 }),
        );
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          stream = controller;
          init?.signal?.addEventListener('abort', () =>
            controller.error(new DOMException('Stopped', 'AbortError')),
          );
        },
      });
      return Promise.resolve(new Response(body, { status: 200 }));
    };
  });
}

interface Names {
  player: string;
  team: string;
}

async function names(page: Page): Promise<Names> {
  const player = (await (await page.request.get(`/api/players/${PLAYER}`)).json()) as {
    name: string;
  };
  const team = (await (await page.request.get(`/api/teams/${TEAM}`)).json()) as { name: string };
  return { player: player.name, team: team.name };
}

const fact = (id: string, kind: string, display: string, entity?: number) => ({
  id,
  kind,
  display,
  card_ref: null,
  field: kind === 'number' ? 'q1 / headers won per 90' : `data / ${kind} name`,
  ...(entity ? { entity_id: String(entity) } : {}),
});

function answer({ player, team }: Names, over: Record<string, unknown> = {}) {
  const blocks = [
    { type: 'verdict', template: '{f1} is the best fit for a centre-back who wins headers.' },
    {
      type: 'point',
      template: '{f1} wins {f2} headers per 90, in the {f3}th percentile for the position.',
    },
    { type: 'point', template: 'He plays for {f4}, who give him plenty of the ball.' },
    { type: 'caution', template: 'Watch: only average at carrying the ball forward.' },
  ];
  const template = blocks.map((b) => b.template).join('\n');
  return {
    insight_source: 'ai',
    kind: 'data',
    insight_basis: 'Written by AI from tool results.',
    text: `${player} is the best fit for a centre-back who wins headers.`,
    template,
    blocks,
    facts: [
      fact('f1', 'player', player, PLAYER),
      fact('f2', 'number', '5.11'),
      fact('f3', 'number', '94'),
      fact('f4', 'team', team, TEAM),
    ],
    caveats: ['Synthetic data.'],
    available: true,
    reason: null,
    evidenced: true,
    tools_used: [{ tool: 'rank_players', handle: 'q1', ok: true, note: 'Ranked centre-backs' }],
    cards: [
      {
        id: 'rank_players',
        title: 'Centre-backs ranked by headers won and progressive passing',
        type: 'table',
        subtitle: '',
        labels: [],
        series: [],
        kpis: [],
        rows: [
          {
            rank: '1',
            player,
            team,
            headers: '5.11 (94th)',
            passes: '6.29 (96th)',
            minutes: '2,104',
          },
        ],
        insight: '',
        insight_source: 'deterministic',
        insight_basis: '',
        suggested_questions: [],
        has_data: true,
        empty_reason: null,
        caveats: [],
        meta: {
          columns: [
            { key: 'rank', label: 'Rank' },
            { key: 'player', label: 'Player' },
            { key: 'team', label: 'Team' },
            { key: 'headers', label: 'Headers won per 90' },
            { key: 'passes', label: 'Progressive passes per 90' },
            { key: 'minutes', label: 'Minutes' },
          ],
        },
        period_scope: 'snapshot',
        period: null,
      },
    ],
    rounds: 2,
    follow_ups: [`Who plays like ${player}?`, `How is ${team} doing?`],
    ...over,
  };
}

const panel = (page: Page) => page.getByRole('dialog', { name: 'Scout Desk' });

async function openDesk(page: Page): Promise<void> {
  const button = page.getByRole('button', { name: 'Ask Scout Desk' });
  await hydrated(button);
  await button.click();
  await expect(panel(page)).toBeVisible();
}

async function ask(page: Page, question = 'Who wins the most headers?'): Promise<void> {
  const before = await page.evaluate(() => window.__chat.asked.length);
  await page.getByLabel('Your question').fill(question);
  await page.getByRole('button', { name: 'Send' }).click();
  await expect.poll(() => page.evaluate(() => window.__chat.asked.length)).toBe(before + 1);
}

async function emit(page: Page, ...events: unknown[]): Promise<void> {
  await page.evaluate((list) => list.forEach((e) => window.__chat.emit(e)), events);
}

async function reply(page: Page, response: unknown): Promise<void> {
  await emit(page, { type: 'start' }, { type: 'answer', response });
  await page.evaluate(() => window.__chat.end());
}

/** Nothing in the panel may be wider than its log, or clipped by its own box. */
async function expectNothingCutOff(page: Page): Promise<void> {
  const clipped = await page.getByTestId('chat-log').evaluate((log) => {
    const out: string[] = [];
    if (log.scrollWidth > log.clientWidth + 1) out.push('the log scrolls sideways');
    for (const el of log.querySelectorAll<HTMLElement>('p, li, button, a, span')) {
      // A table scrolls on its own; hidden text for screen readers is meant to be clipped.
      if (el.closest('table, .sr-only') || el.classList.contains('sr-only')) continue;
      const style = getComputedStyle(el);
      const hides = style.overflowX === 'hidden' || style.textOverflow === 'ellipsis';
      if (hides && el.scrollWidth > el.clientWidth + 1) out.push(el.textContent ?? el.tagName);
    }
    return out;
  });
  expect(clipped).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await mockChat(page);
});

test.describe('Scout Desk answers', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('an answer is drawn line by line, with evidence on figures and links on names', async ({
    page,
  }) => {
    await page.goto('/');
    const who = await names(page);
    await openDesk(page);
    await ask(page);
    await reply(page, answer(who));

    const lines = page.getByTestId('answer-blocks');
    await expect(lines.locator('[data-block="verdict"]')).toContainText(who.player);
    await expect(lines.getByRole('listitem')).toHaveCount(3);
    await expect(lines.locator('[data-block="caution"]')).toContainText('Watch:');

    const figure = lines.getByText('5.11', { exact: true });
    await expect(figure).toHaveAttribute('title', 'From ScoutLens data: headers won per 90');
    await figure.focus();
    await expect(figure).toBeFocused();

    const verdict = (await lines.locator('[data-block="verdict"]').boundingBox())!;
    const log = (await page.getByTestId('chat-log').boundingBox())!;
    expect(verdict.y).toBeGreaterThanOrEqual(log.y);
    await expectNothingCutOff(page);

    await lines.getByRole('link', { name: who.team }).click();
    await expect(page).toHaveURL(new RegExp(`/teams/${TEAM}`));
    // Docked beside the page, the panel stays with its answer.
    await expect(lines.getByRole('link', { name: who.player }).first()).toHaveAttribute(
      'href',
      `/players/${PLAYER}`,
    );
  });

  test('a conversation saved before answers came in lines still shows', async ({ page }) => {
    await page.addInitScript(() => {
      const turns = [
        { role: 'user', content: 'How much has he played?', data_version: 'old' },
        {
          role: 'assistant',
          content: 'He played 1200 minutes.',
          data_version: 'old',
          response: {
            insight_source: 'ai',
            insight_basis: 'Written by AI from tool results.',
            text: 'He played 1200 minutes.',
            template: 'He played {f1} minutes.',
            facts: [
              { id: 'f1', kind: 'number', display: '1200', card_ref: null, field: 'q1 / minutes' },
            ],
            caveats: [],
            available: true,
            reason: null,
            evidenced: true,
            tools_used: [],
            kind: 'data',
          },
        },
      ];
      sessionStorage.setItem('scoutlens.chat.v1', JSON.stringify({ version: 1, turns }));
    });
    await page.goto('/');
    await openDesk(page);
    await expect(page.getByTestId('ai-text')).toHaveText('He played 1200 minutes.');
    await expect(page.getByTestId('chat-earlier-build')).toBeVisible();
  });
});

test.describe('Scout Desk on a page', () => {
  test('a match page sends its match id', async ({ page }) => {
    await page.goto('/matches');
    await page.getByTestId('match-row').first().getByRole('link').click();
    await expect(page).toHaveURL(/\/matches\/\d+\/replay/);
    const id = Number(/\/matches\/(\d+)/.exec(page.url())![1]);
    await openDesk(page);
    await ask(page, 'What happened in this match?');
    const sent = await page.evaluate(() => window.__chat.asked[0]);
    expect(sent?.context).toEqual({ view: 'replay', id });
    expect(sent?.persona).toBe('match');
  });

  test('the compare page sends its players', async ({ page }) => {
    await page.goto(`/compare?ids=${PLAYER},${OTHER}`);
    await openDesk(page);
    await ask(page, 'Which of these players wins more headers?');
    const sent = await page.evaluate(() => window.__chat.asked[0]);
    expect(sent?.context).toEqual({ view: 'compare', ids: [PLAYER, OTHER] });
  });

  test('a player page offers starters about this player', async ({ page }) => {
    await page.goto(`/players/${PLAYER}`);
    await openDesk(page);
    await expect(
      page.getByTestId('chat-starters').getByRole('button', {
        name: 'Where is this player weakest?',
      }),
    ).toBeVisible();
  });
});

test.describe('Scout Desk states', () => {
  test('says it is looking up, then writing, and can be stopped', async ({ page }) => {
    await page.goto('/');
    await openDesk(page);
    await ask(page);
    const live = page.getByTestId('chat-live');
    await expect(live).toContainText('Looking it up');
    await emit(
      page,
      { type: 'start' },
      { type: 'step', n: 1, tool: 'rank_players', handle: 'q1', ok: true, note: 'x' },
    );
    await expect(live).toContainText('Ranking players');
    await emit(page, { type: 'writing' });
    await expect(live).toContainText('Writing the answer');
    await panel(page).getByRole('button', { name: 'Stop' }).click();
    await expect(page.getByTestId('chat-stopped')).toBeVisible();
    await expect(live).toHaveCount(0);
  });

  test('says when it failed, when the day is used up and when no AI wrote', async ({ page }) => {
    await page.goto('/');
    const who = await names(page);
    await openDesk(page);

    await ask(page);
    await emit(page, { type: 'start' }, { type: 'error', message: 'x' });
    await page.evaluate(() => window.__chat.end());
    await expect(panel(page).getByRole('alert')).toContainText('could not be reached');

    await page.evaluate(() => {
      window.__chat.refuse = 'You have asked your questions for today. Come back tomorrow.';
    });
    await ask(page);
    await expect(panel(page).getByRole('alert')).toContainText('Come back tomorrow.');

    await page.evaluate(() => {
      window.__chat.refuse = null;
    });
    await ask(page);
    await reply(
      page,
      answer(who, {
        insight_source: 'deterministic',
        text: `${who.player} wins 5.11 headers per 90.`,
        template: `${who.player} wins 5.11 headers per 90.`,
        blocks: undefined,
        facts: [],
        cards: [],
        follow_ups: [],
        available: false,
        reason: 'The AI has used its budget for today.',
      }),
    );
    await expect(page.getByTestId('chat-reason')).toContainText('used its budget for today');
    await expect(panel(page).getByTestId('ai-badge')).toHaveText('Computed');
    await expect(panel(page).getByRole('alert')).toHaveCount(0);
  });

  test('with reduced motion the answer is there at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const who = await names(page);
    await openDesk(page);
    await ask(page);
    await reply(page, answer(who));
    await expect(page.getByTestId('answer-blocks')).toBeVisible();
    await expect(panel(page).locator('[data-typing]')).toHaveCount(0);
  });
});

test.describe('Scout Desk sizes', () => {
  test('cuts nothing off in the 384 px dock', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const who = await names(page);
    await openDesk(page);
    await ask(page);
    await reply(page, answer(who));
    await expect(page.getByTestId('chat-follow-ups')).toBeVisible();
    await expect(panel(page)).toHaveAttribute('data-variant', 'dock');
    expect((await panel(page).boundingBox())!.width).toBe(384);
    await expectNothingCutOff(page);
  });

  test('is a sheet on a phone, which closes when a name is followed', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const who = await names(page);
    // On a phone the top bar's button opens the same panel.
    await openDesk(page);
    await ask(page);
    await reply(page, answer(who));
    await expect(panel(page)).toHaveAttribute('data-variant', 'sheet');
    await expect(page.getByTestId('chat-follow-ups')).toBeVisible();
    await expectNothingCutOff(page);
    await page.getByTestId('answer-blocks').getByRole('link', { name: who.team }).click();
    await expect(page).toHaveURL(new RegExp(`/teams/${TEAM}`));
    await expect(panel(page)).toHaveCount(0);
  });
});

for (const scheme of ['light', 'dark'] as const) {
  test(`an answer passes axe, ${scheme} theme`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.addInitScript((s) => localStorage.setItem('scoutlens-theme', s), scheme);
    await page.goto('/');
    const who = await names(page);
    await openDesk(page);
    await ask(page);
    await reply(page, answer(who));
    await expect(page.getByTestId('chat-follow-ups')).toBeVisible();
    const results = await new AxeBuilder({ page })
      .include('[data-variant="dock"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(
      results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
      ),
    ).toEqual([]);
  });
}
