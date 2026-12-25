import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hydrated } from './hydration';

/**
 * A card in the page's main content. While a page streams in, React holds a second, hidden copy of
 * it outside `#content`, and a lookup by test id alone fails if it lands in that moment.
 */
const cardSlot = (page: Page, id: string) => page.locator('#content').getByTestId(`card-${id}`);

/** A dashboard with a weak centre-back group: the fixture DB has no position strength (pools too small). */
const card = (over: Record<string, unknown>) => ({
  title: '',
  subtitle: '',
  labels: [],
  series: [],
  kpis: [],
  rows: [],
  insight: '',
  insight_source: 'deterministic',
  insight_basis: [],
  caveats: [],
  has_data: true,
  empty_reason: null,
  period_scope: 'snapshot',
  meta: {},
  ...over,
});

const SYNTHETIC_DASHBOARD = {
  view: 'team',
  period_applied_to: 1,
  failed_charts: [],
  charts: [
    card({
      id: 'weak_positions',
      title: 'Position strength',
      type: 'bar',
      rows: [
        {
          position_group: 'CB',
          label: 'Centre-back',
          weighted_percentile: 9,
          minutes: 2400,
          status: 'weak',
          outlier: true,
          search: { pos: 'CB' },
        },
        {
          position_group: 'ST',
          label: 'Striker',
          weighted_percentile: 70,
          minutes: 1800,
          status: 'typical',
          outlier: false,
          search: { pos: 'ST' },
        },
      ],
    }),
  ],
};

test.describe('Teams', () => {
  test('league table leads to a team page with the headline, bridge and placeholder tabs', async ({
    page,
  }) => {
    await page.goto('/?minMinutes=0');
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Teams' })
      .click();
    await expect(page).toHaveURL(/\/teams/);
    await expect(page.getByRole('heading', { level: 1, name: 'Teams' })).toBeVisible();
    const rows = page.getByTestId('team-row');
    await expect(rows.first()).toContainText('Synthetic FC Alpha');
    await expect(page.getByTestId('league-finding')).toBeVisible();
    await rows.first().getByRole('link').click();

    await expect(page).toHaveURL(/\/teams\/\d+/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Synthetic FC Alpha');
    await expect(page.getByTestId('headline-figure')).toContainText('pts');
    await expect(page.getByTestId('xi-board').getByRole('link').first()).toBeVisible();
    // The hero's left column carries the season at a glance, with the record and a way to explain xG.
    const glance = page.getByTestId('season-glance');
    await expect(glance.getByRole('heading', { name: 'Season at a glance' })).toBeVisible();
    await expect(glance).toContainText('Top scorer');
    await expect(glance.getByRole('button', { name: 'What is xG?' })).toBeVisible();
    // The window switch sits on the table it controls.
    await page.getByRole('link', { name: 'Last 10' }).click();
    await expect(page).toHaveURL(/window=last_10/);
    // The bridge closes on screen: its last bar is the goal difference.
    await expect(page.getByRole('img', { name: /in total/ })).toBeVisible();

    await page.getByRole('link', { name: 'What-if' }).click();
    const squadLab = page
      .getByTestId('tab-whatif')
      .getByRole('link', { name: 'Open in Squad lab' });
    await expect(squadLab).toHaveAttribute('href', /\/squad-lab\?team=\d+&comp=/);
    await page.getByRole('link', { name: 'Investigate' }).click();
    // Investigate is live now; with no provider key configured it still answers (AI off, said plainly).
    await expect(page.getByTestId('tab-investigate')).toContainText('step by step');
    // The real NDJSON stream through the proxy: with no provider key the first answer line says the AI is off.
    await page.getByRole('button', { name: 'Investigate', exact: true }).click();
    await expect(page.getByTestId('investigate-answer')).toContainText('not available');

    await page.getByRole('link', { name: 'Insights' }).click();
    // Fixture pools are too small for position strength: the card says why rather than staying blank.
    await expect(cardSlot(page, 'weak_positions')).toContainText('No position group is scored');
  });

  test('the insights tab ranks high turnovers beside PPDA', async ({ page }) => {
    await page.goto('/teams');
    const teamHref = await page
      .getByTestId('team-row')
      .first()
      .getByRole('link')
      .getAttribute('href');
    await page.goto(`${teamHref}${teamHref?.includes('?') ? '&' : '?'}tab=insights`);
    const card = cardSlot(page, 'team_pressing');
    await expect(card).toHaveAttribute('data-state', 'ready');
    await expect(card.getByRole('heading', { name: 'Pressing' })).toBeVisible();
    // The fixture leader won the ball high 13 times in 2 matches, once going on to shoot.
    await expect(card.getByText(/6\.5 times a match \(1st of 2\)/)).toBeVisible();
    await expect(card.getByText(/Times a match the team won the ball in open play/)).toBeVisible();
    // The funnel states the season totals (13 won high, 1 ended in a shot) in text as well as bars.
    const zone = card.getByTestId('pressing-zone');
    await expect(zone).toBeVisible();
    await zone.scrollIntoViewIfNeeded();
    // The shaded zone sweeps in once the pitch is on screen; a browser that never reports it visible leaves it at width 0.
    await expect
      .poll(async () => (await zone.locator('span[aria-hidden]').first().boundingBox())?.width ?? 0)
      .toBeGreaterThan(50);
    await expect(
      card
        .getByTestId('pressing-funnel')
        .getByText(/13 high turnovers this season; 1 ended in a shot \(8%\)/),
    ).toBeAttached();
  });

  test('the league table shows high turnovers a match, 6.5 for the fixture leader', async ({
    page,
  }) => {
    await page.goto('/teams');
    const table = page.getByTestId('league-table');
    await expect(table.getByRole('columnheader', { name: /High turnovers/ })).toBeVisible();
    await expect(page.getByTestId('team-row').first()).toContainText('6.5');
  });

  test('rated midfield reads as a rating, with a list of 6s and a list of 8s', async ({ page }) => {
    const target = (id: number, name: string, group: string, pool: string) => ({
      player_id: id,
      name,
      team: 'Invented United',
      weighted_percentile: 77,
      minutes: 2000,
      role_label: null,
      rating_group: group,
      pool_label: pool,
    });
    const six = target(1, 'Sam Six', 'MID6', '36 holding midfielders');
    const eight = target(2, 'Eli Eight', 'MID8', '31 box-to-box or playmaker midfielders');
    const [strength] = SYNTHETIC_DASHBOARD.charts;
    const midfield = {
      position_group: 'DM_CM',
      label: 'Midfield',
      weighted_percentile: 31,
      minutes: 2400,
      status: 'weak',
      basis: 'rating',
      pool_label: '36 holding midfielders and 31 box-to-box or playmaker midfielders',
      search: { pos: 'DM_CM' },
      targets: [six, eight],
      rating_lists: [
        { rating_group: 'MID6', label: 'Holding midfielder (6)', players: [six] },
        { rating_group: 'MID8', label: 'Box-to-box or playmaker (8)', players: [eight] },
      ],
    };
    await page.route('**/api/teams/*/dashboard*', (route) =>
      route.fulfill({
        json: { ...SYNTHETIC_DASHBOARD, charts: [{ ...strength, rows: [midfield] }] },
      }),
    );
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(await insightsUrl(page));
    const card = cardSlot(page, 'weak_positions');
    await expect(card).toContainText('Rating 31');
    await expect(card).not.toContainText(/\d+(st|nd|rd|th) percentile/);
    await expect(card.getByRole('list', { name: 'Holding midfielder (6)' })).toContainText(
      'Sam Six',
    );
    await expect(card.getByRole('list', { name: 'Box-to-box or playmaker (8)' })).toContainText(
      'Eli Eight',
    );
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('a weak position leads to the player search pre-filtered to that position', async ({
    page,
  }) => {
    await page.route('**/api/teams/*/dashboard*', (route) =>
      route.fulfill({ json: SYNTHETIC_DASHBOARD }),
    );
    await page.goto('/teams');
    const teamHref = await page
      .getByTestId('team-row')
      .first()
      .getByRole('link')
      .getAttribute('href');
    // A fresh page load: the Overview tab seeds the dashboard from the server, which a browser mock cannot reach.
    await page.goto(`${teamHref}${teamHref?.includes('?') ? '&' : '?'}tab=insights`);
    await page.getByRole('link', { name: /Search for Centre-back players/ }).click();
    await expect(page).toHaveURL(/pos=CB/);
    await expect(
      page.getByRole('group', { name: 'Position' }).getByRole('button', { name: 'Centre-back' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  test('the what-if tab opens the squad lab with the team already chosen', async ({ page }) => {
    await page.goto('/teams');
    await page.getByTestId('team-row').first().getByRole('link').click();
    await page.getByRole('link', { name: 'What-if' }).click();
    await page.getByRole('link', { name: 'Open in Squad lab' }).click();
    await expect(page).toHaveURL(/\/squad-lab\?team=\d+/);
    await expect(page.getByLabel('Team', { exact: true })).toHaveValue(/\d+/);
    await expect(page.getByTestId('slot-GK1')).toBeVisible();
  });

  test('an unknown team is a 404', async ({ page }) => {
    const response = await page.goto('/teams/999999');
    expect(response?.status()).toBe(404);
  });
});

/** A set-pieces card and its shots, hand made so that every figure below can be counted. */
const setPieceRow = (side: string, origin: string, over: Record<string, unknown>) => ({
  side,
  origin,
  restarts: null,
  shots: 0,
  goals: 0,
  xg: 0,
  ...over,
});
const setPieceRows = (side: string) => [
  setPieceRow(side, 'corner', { restarts: 75, shots: 3, goals: 1, xg: 0.9 }),
  setPieceRow(side, 'free_kick', { restarts: 53, shots: 1, xg: 0.1 }),
  setPieceRow(side, 'direct_free_kick', { restarts: 12, shots: 1, xg: 0.1 }),
  setPieceRow(side, 'long_throw', { restarts: 62 }),
  setPieceRow(side, 'penalty', { shots: 5, goals: 4, xg: 3.9 }),
  setPieceRow(side, 'open_play', { shots: 400, goals: 50, xg: 45 }),
];
const setPieceKpi = (side: string, rank: number) => ({
  ...setPieceRow(side, 'set_pieces', { restarts: 202, shots: 5, goals: 1, xg: 1.1 }),
  id: `set_pieces_${side}`,
  goals_lo: 0,
  goals_hi: 3,
  matches: 38,
  of: 20,
  rank_xg: rank,
  rank_xg_lo: 2,
  rank_xg_hi: 11,
  rank_shots: rank,
  rank_shots_lo: 1,
  rank_shots_hi: 9,
});
const SET_PIECE_DASHBOARD = {
  ...SYNTHETIC_DASHBOARD,
  charts: [
    card({
      id: 'set_pieces',
      title: 'Set pieces',
      type: 'table',
      rows: [...setPieceRows('for'), ...setPieceRows('against')],
      kpis: [setPieceKpi('for', 2), setPieceKpi('against', 7)],
      meta: { own_goals: { for: 2, against: 1 } },
    }),
  ],
};
const setPieceShot = (id: string, origin: string, over: Record<string, unknown> = {}) => ({
  event_id: id,
  minute: 10,
  x: 108,
  y: 36,
  xg: 0.3,
  outcome: 'Off T',
  is_goal: false,
  body_part: 'Head',
  player_id: 1,
  player: 'Synthetic Header With A Rather Long Name',
  origin,
  ...over,
});
const SET_PIECE_SHOTS = {
  team_id: 1,
  comp_season: '2_27',
  shots: {
    for: [
      setPieceShot('a', 'corner', { outcome: 'Goal', is_goal: true }),
      setPieceShot('b', 'corner', { x: 112, y: 44 }),
      setPieceShot('c', 'corner', { x: 102, y: 30 }),
      setPieceShot('d', 'free_kick', { x: 100, y: 50, xg: 0.1 }),
      setPieceShot('e', 'direct_free_kick', { x: 96, y: 40, xg: 0.1, minute: 55 }),
    ],
    against: [setPieceShot('f', 'corner', { x: 110, y: 41 })],
  },
  targets: [
    {
      player_id: 1,
      name: 'Synthetic Header With A Rather Long Name',
      shots: 4,
      goals: 1,
      xg: 1,
    },
  ],
  takers: [
    {
      player_id: 2,
      name: 'Synthetic Taker With A Rather Long Name',
      corners: 75,
      free_kicks: 53,
      long_throws: 62,
      direct_free_kicks: 12,
      direct_goals: 1,
      shots: 40,
      goals: 5,
      xg: 6.1,
    },
  ],
};

async function insightsUrl(page: Page): Promise<string> {
  await page.goto('/teams');
  const teamHref = await page
    .getByTestId('team-row')
    .first()
    .getByRole('link')
    .getAttribute('href');
  return `${teamHref}${teamHref?.includes('?') ? '&' : '?'}tab=insights`;
}

test.describe('Set pieces card', () => {
  /** Opens the Insights tab with the hand-made card and, unless it is to fail, its shots. */
  async function open(page: Page, shots: 'ok' | 'fail' = 'ok') {
    await page.route('**/api/teams/*/dashboard*', (route) =>
      route.fulfill({ json: SET_PIECE_DASHBOARD }),
    );
    await page.route('**/api/teams/*/set-pieces*', (route) =>
      shots === 'ok'
        ? route.fulfill({ json: SET_PIECE_SHOTS })
        : route.fulfill({ status: 500, json: { message: 'down' } }),
    );
    await page.goto(await insightsUrl(page));
    const slot = cardSlot(page, 'set_pieces');
    await expect(slot).toHaveAttribute('data-state', 'ready');
    return slot;
  }

  test('the fixture team has a card with both maps from the real API', async ({ page }) => {
    await page.goto(await insightsUrl(page));
    const slot = cardSlot(page, 'set_pieces');
    await expect(slot).toHaveAttribute('data-state', 'ready');
    await expect(slot.getByRole('heading', { name: 'How dangerous are they?' })).toBeVisible();
    await expect(slot.getByTestId('set-piece-map-for')).toBeVisible();
    await expect(slot.getByTestId('set-piece-map-against')).toBeVisible();
  });

  test('answers the four questions, and one filter drives both pitches by keyboard', async ({
    page,
  }) => {
    const slot = await open(page);
    for (const name of [
      'How dangerous are they?',
      'How do they defend them?',
      'Who are the main targets?',
      'Who takes them?',
    ])
      await expect(slot.getByRole('heading', { name })).toBeVisible();
    await expect(slot.getByTestId('rank-for-xg')).toContainText('2nd most (likely 2nd to 11th)');
    await expect(slot.getByTestId('rank-against-xg')).toContainText('7th fewest');
    const taken = slot.getByTestId('set-piece-map-for');
    const faced = slot.getByTestId('set-piece-map-against');
    await expect(taken).toContainText('5 shots, 1 goal, 1.1 xG');

    const all = await hydrated(slot.getByRole('button', { name: 'All', exact: true }));
    await all.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    const corners = slot.getByRole('button', { name: 'Corners' });
    await expect(corners).toBeFocused();
    await expect(corners).toHaveAttribute('aria-pressed', 'true');
    await expect(taken).toContainText('3 shots, 1 goal, 0.9 xG');
    await expect(faced).toContainText('1 shot, 0 goals, 0.3 xG');

    await slot.getByRole('button', { name: 'Long throws' }).press('Space');
    await expect(taken.getByText('No shots from long throws').first()).toBeVisible();
    await expect(taken.getByRole('img')).toBeVisible();
  });

  test('keeps the summary when the shots fail, with a retry', async ({ page }) => {
    const slot = await open(page, 'fail');
    const alert = slot.getByRole('alert');
    await expect(alert).toContainText('did not load', { timeout: 20_000 });
    await expect(alert.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(slot.getByTestId('set-piece-summary-for')).toContainText('1 goal from 1.1 xG');
    await expect(slot.getByTestId('set-piece-types-for')).toContainText('All set pieces');
  });

  test('fits a phone without sideways scroll, with touch-sized filter buttons', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 375, height: 812 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const slot = await open(page);
    await expect(slot.getByTestId('set-piece-takers')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    for (const button of await slot.getByRole('group').getByRole('button').all()) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await context.close();
  });

  test('shows the final state at once with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const slot = await open(page);
    const taken = slot.getByTestId('set-piece-map-for');
    await expect(taken.locator('[role="graphics-symbol"]')).toHaveCount(5);
    for (const mark of await taken.locator('[role="graphics-symbol"]').all())
      await expect(mark).toHaveAttribute('opacity', '1');
    await expect(slot.getByTestId('rank-ruler').first()).toBeVisible();
    await expect(slot.getByTestId('rank-ruler').locator('[data-reveal]')).toHaveCount(0);
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`has no axe violations in the ${scheme} theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await page.addInitScript((s) => localStorage.setItem('scoutlens-theme', s), scheme);
      const slot = await open(page);
      await expect(slot.getByTestId('set-piece-takers')).toBeVisible();
      const results = await new AxeBuilder({ page })
        .include('[data-testid="card-set_pieces"]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(
        results.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
        ),
      ).toEqual([]);
    });
  }

  test('draws the bridge without a sideways scroll on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/teams/901');
    const bridge = cardSlot(page, 'gd_bridge');
    await expect(bridge.getByRole('img', { name: /in total/ })).toHaveAttribute(
      'viewBox',
      /^0 0 (320|[0-2]\d\d) /,
    );
    const scrolling = await bridge.evaluate((card) =>
      [card, ...card.querySelectorAll<HTMLElement>('*')]
        // The hidden table's box is 1px wide on purpose.
        .filter((el) => el instanceof HTMLElement && !el.closest('.sr-only'))
        .filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth)
        .map((el) => `${el.tagName}.${el.className}`),
    );
    expect(scrolling).toEqual([]);
  });
});
