import { expect, test, type Page } from '@playwright/test';
import { hydrated } from './hydration';

/** Opens the profile of the first search result (fixture data: figures are synthetic). */
async function openFirstProfile(page: Page) {
  await page.goto('/?minMinutes=0');
  const rows = page.getByTestId('player-row');
  await expect(rows.first()).toBeVisible();
  await (await hydrated(rows.first().getByRole('link').first())).click();
  await expect(page).toHaveURL(/\/players\/\d+/);
  // The route shows its loading screen first; the page is ready once its own heading is there.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await hydrated(page.getByRole('tab', { name: 'Overview' }));
  // The click scrolled the list; the new page starts at the top, as a visitor's would.
  await page.evaluate(() => window.scrollTo(0, 0));
  // The sticky bar repeats the header's buttons until it catches up with that scroll.
  await expect(page.getByRole('region', { name: 'Player summary' })).toHaveCount(0);
}

test.describe('Player profile', () => {
  test('a card downloads as a PNG named after the card and the player', async ({ page }) => {
    await openFirstProfile(page);
    const card = page.getByTestId('card-key_metrics_table');
    await expect(card).toHaveAttribute('data-state', 'ready');
    await card.getByRole('button', { name: /^Options for/ }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('menuitem', { name: 'Download image' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^scoutlens-key-metrics-table-player-\d+\.png$/);
  });

  test('Copy link puts the page address on the clipboard and confirms it', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openFirstProfile(page);
    await page.getByRole('button', { name: 'Copy link' }).first().click();
    await expect(page.getByText('Link copied')).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe(page.url());
  });

  test('opens with a hero and renders every tab with each card in its own state', async ({
    page,
  }) => {
    await openFirstProfile(page);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Add to shortlist/ })).toBeVisible();
    // The old four KPI tiles are gone: the highlights carry those figures.
    await expect(page.getByRole('group', { name: 'Headline figures' })).toHaveCount(0);
    await expect(
      page.getByRole('tablist', { name: 'Player sections' }).getByRole('tab'),
    ).toHaveText(['Overview', 'Pitch maps', 'Similar', 'Report']);

    // Overview: highlights and the cards. Fixture pools are below the percentile minimum, so some
    // cards are empty with a reason: the contract is that none is blank or stuck loading.
    await expect(page.getByRole('heading', { name: 'Highlights' })).toBeVisible();
    for (const id of ['radar', 'form_trend', 'key_metrics_table']) {
      await expect(page.getByTestId(`card-${id}`)).toHaveAttribute('data-state', 'ready');
    }

    await page.getByRole('tab', { name: 'Similar' }).click();
    await expect(page.getByTestId('card-similar_preview')).toHaveAttribute('data-state', 'ready');

    await page.getByRole('tab', { name: 'Pitch maps' }).click();
    await expect(page.getByRole('tab', { name: 'Shots' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('card-shot_map')).toHaveAttribute('data-state', 'ready');
    await expect(page.getByRole('img', { name: 'StatsBomb' })).toBeVisible();
  });

  test('the rating card says why a player has none', async ({ page }) => {
    // No fixture player reaches the minutes bar, so the build rates nobody.
    await page.goto('/players/90104?comp=9001_1');
    const card = page.getByTestId('card-rating');
    await expect(card).toHaveAttribute('data-state', 'ready');
    await expect(card.getByRole('heading', { name: 'Rating' })).toBeVisible();
    await expect(card.getByRole('status')).toContainText(/rating/i);
  });

  test("the aerial duels card counts a centre-back's headers won, with lost duels for context", async ({
    page,
  }) => {
    // Fixture player 90104 is the left centre-back who makes the headed clearance in each half.
    await page.goto('/players/90104?comp=9001_1');
    const card = page.getByTestId('card-aerials');
    await expect(card).toHaveAttribute('data-state', 'ready');
    await expect(card.getByRole('heading', { name: 'Aerial duels' })).toBeVisible();
    await expect(card.getByText('Won 4 of 4 aerial duels (100.0%).')).toBeVisible();
    const ranked = card.getByRole('list', { name: 'Aerial duels' });
    await expect(ranked.getByText('Aerial duels won')).toBeVisible();
    await expect(ranked.getByText('Aerial win rate')).toBeVisible();
    // The neutral count is a figure for context, not a ranked bar.
    await expect(ranked.getByText('Aerial duels lost')).toHaveCount(0);
    await expect(card.getByText('For context, not ranked')).toBeVisible();
    await expect(card.getByText('Aerial duels lost')).toBeVisible();
  });

  test('possession-adjusted defending sits beside the raw counts, with the team share as context', async ({
    page,
  }) => {
    await page.goto('/players/90103?comp=9001_1');
    const card = page.getByTestId('card-possession_adjusted');
    await expect(card).toHaveAttribute('data-state', 'ready');
    await expect(
      card.getByRole('heading', { name: 'Defending, adjusted for possession' }),
    ).toBeVisible();
    const ranked = card.getByRole('list', { name: 'Defending, adjusted for possession' });
    await expect(ranked.getByText('Tackles won', { exact: true })).toBeVisible();
    await expect(ranked.getByText('Tackles won, possession-adjusted')).toBeVisible();
    await expect(card.getByText("Team's share of passes while on the pitch")).toBeVisible();
    await expect(card.getByText(/^The team had \d+\.\d% of the passes/)).toBeVisible();
  });

  test('pressing shows counterpresses beside all pressures', async ({ page }) => {
    await openFirstProfile(page);
    const card = page.getByTestId('card-pressing');
    await expect(card).toHaveAttribute('data-state', 'ready');
    await expect(card.getByRole('heading', { name: 'Pressing' })).toBeVisible();
  });

  test('crosses and entry passes are on the profile', async ({ page }) => {
    await openFirstProfile(page);
    const card = page.getByTestId('card-crossing');
    await expect(card).toHaveAttribute('data-state', 'ready');
    await expect(card.getByRole('heading', { name: 'Crosses and entry passes' })).toBeVisible();
  });

  test('chance creation shows the familiar passing figures beside the wider ones', async ({
    page,
  }) => {
    await openFirstProfile(page);
    const card = page.getByTestId('card-chance_creation');
    await expect(card).toHaveAttribute('data-state', 'ready');
    await expect(card.getByRole('heading', { name: 'Chance creation' })).toBeVisible();
    await expect(
      card.getByText(/^\d+ shot-creating actions?, \d+ of them before a goal/),
    ).toBeVisible();
  });

  test('the active tab carries one sliding bar and two top-level panels never show at once', async ({
    page,
  }) => {
    await openFirstProfile(page);
    const list = page.getByRole('tablist', { name: 'Player sections' });
    await expect(list.getByTestId('tab-bar')).toHaveCount(1);
    await expect(list.getByRole('tab', { name: 'Overview' }).getByTestId('tab-bar')).toHaveCount(1);

    // Record the number of Radix tab panels (those not nested inside another panel: the pitch
    // views have a panel of their own inside the Pitch maps one) on every frame of the switches.
    await page.evaluate(() => {
      const w = window as unknown as { __maxPanels: number; __watch: boolean };
      w.__maxPanels = 0;
      w.__watch = true;
      const sel = '[role="tabpanel"]:not([role="tabpanel"] [role="tabpanel"])';
      const tick = () => {
        w.__maxPanels = Math.max(w.__maxPanels, document.querySelectorAll(sel).length);
        if (w.__watch) requestAnimationFrame(tick);
      };
      tick();
      new MutationObserver(() => {
        w.__maxPanels = Math.max(w.__maxPanels, document.querySelectorAll(sel).length);
      }).observe(document.body, { childList: true, subtree: true, attributes: true });
    });
    for (const name of ['Similar', 'Report', 'Pitch maps', 'Overview']) {
      await list.getByRole('tab', { name }).click();
      await expect(list.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
      await expect(list.getByTestId('tab-bar')).toHaveCount(1);
      await expect(list.getByRole('tab', { name }).getByTestId('tab-bar')).toHaveCount(1);
      await page.waitForTimeout(500);
    }
    const max = await page.evaluate(() => {
      const w = window as unknown as { __maxPanels: number; __watch: boolean };
      w.__watch = false;
      return w.__maxPanels;
    });
    expect(max).toBe(1);
  });

  test('the radar settles on the data: its table and its drawn shape stop changing', async ({
    page,
  }) => {
    await openFirstProfile(page);
    const radar = page.getByTestId('card-radar');
    await expect(radar).toHaveAttribute('data-state', 'ready');
    const table = radar.locator('table');
    if ((await table.count()) === 0) return; // fixture pools too small for a radar: empty with a reason
    const cells = () => table.locator('td').allInnerTexts();
    const shape = () =>
      radar.locator('polygon').evaluateAll((els) => els.map((e) => e.getAttribute('points')));
    const before = await cells();
    expect(before.length).toBeGreaterThan(0);
    // Once the growth is over the polygon holds still and the figures are the ones it started with.
    await page.waitForTimeout(2000);
    const settled = await shape();
    await page.waitForTimeout(500);
    expect(await shape()).toEqual(settled);
    expect(await cells()).toEqual(before);
    for (const dot of await radar.locator('svg > g[style]').all()) {
      await expect(dot).toHaveCSS('opacity', '1');
    }
  });

  test('the hero board draws his shots with the magnet when he has taken some', async ({
    page,
  }) => {
    await openFirstProfile(page);
    const board = page.getByRole('img', { name: /non-penalty shots? in the attacking third/ });
    if ((await board.count()) === 0) {
      // Fixture players with no non-penalty shots get the plain hero, with no empty pitch.
      await expect(page.getByTestId('board-magnet')).toHaveCount(0);
      return;
    }
    await expect(board).toBeVisible();
    await expect(page.getByTestId('board-magnet')).toBeVisible();
    await expect(
      page.getByRole('group', { name: 'Non-penalty goals against expected goals' }),
    ).toBeVisible();
  });

  test('s adds the player to the shortlist and s again removes them, each with a toast', async ({
    page,
  }) => {
    await openFirstProfile(page);
    await page.locator('body').click({ position: { x: 1, y: 1 } });
    await page.keyboard.press('s');
    await expect(page.getByText(/added to your shortlist/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'On your shortlist' }).first()).toBeVisible();
    await page.keyboard.press('s');
    await expect(page.getByText(/removed from your shortlist/)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Add to shortlist/ }).first()).toBeVisible();
  });

  test('the inline Ask block answers a starter question without leaving the page', async ({
    page,
  }) => {
    await openFirstProfile(page);
    await page.route(/\/ai\/chat/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          text: 'Computed answer for this player.',
          template: '',
          facts: [],
          insight_source: 'deterministic',
          insight_basis: '',
          evidenced: false,
          available: true,
          reason: null,
          caveats: [],
          cards: [],
          tools_used: [],
          follow_ups: [],
        }),
      }),
    );
    const ask = page.getByTestId('ask-block');
    await ask.getByRole('button', { name: 'Where is this player weakest?' }).click();
    await expect(ask.getByTestId('ask-answer')).toContainText('Computed answer for this player.');
  });

  test('a compact header with the actions appears once the hero has scrolled away', async ({
    page,
  }) => {
    await openFirstProfile(page);
    await expect(page.getByRole('region', { name: 'Player summary' })).toHaveCount(0);
    await page.evaluate(() => {
      document.body.style.minHeight = '4000px';
      window.scrollTo(0, 1200);
    });
    const bar = page.getByRole('region', { name: 'Player summary' });
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('link', { name: 'Compare' })).toBeVisible();
    await expect(bar.getByRole('button', { name: /^Add to shortlist/ })).toBeVisible();
  });

  test('pitch tabs load lazily and switch views', async ({ page }) => {
    const requested: string[] = [];
    page.on('request', (r) => {
      const m = /\/players\/\d+\/pitch\/(\w+)/.exec(r.url());
      if (m?.[1]) requested.push(m[1]);
    });
    await openFirstProfile(page);
    // Nothing from the pitch tabs is requested until the Pitch maps tab is opened.
    await expect(page.getByTestId('card-radar')).toHaveAttribute('data-state', 'ready');
    expect(requested).toEqual([]);
    await page.getByRole('tab', { name: 'Pitch maps' }).click();
    await expect(page.getByTestId('card-shot_map')).toHaveAttribute('data-state', 'ready');
    expect(requested).toEqual(['shots']);

    await page.getByRole('tab', { name: 'Passes' }).click();
    await expect(page.getByTestId('card-pass_map')).toHaveAttribute('data-state', 'ready');
    await page.getByRole('tab', { name: 'Touches' }).click();
    await expect(page.getByTestId('card-heatmap')).toHaveAttribute('data-state', 'ready');
    await page.getByRole('tab', { name: 'Chances created' }).click();
    await expect(page.getByTestId('card-chances_created')).toHaveAttribute('data-state', 'ready');
    expect(new Set(requested)).toEqual(new Set(['shots', 'passes', 'touches', 'creation']));
  });

  test('one failing card does not take the page down, and retry recovers it', async ({ page }) => {
    let fail = true;
    await page.route(/\/players\/\d+\/pitch\/shots/, async (route) => {
      if (fail)
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: '{"error":"forced"}',
        });
      else await route.continue();
    });
    await openFirstProfile(page);
    await page.getByRole('tab', { name: 'Pitch maps' }).click();

    const failed = page.getByTestId('card-shot_map');
    await expect(failed).toHaveAttribute('data-state', 'failed');
    await expect(failed.getByRole('alert')).toContainText('could not be built');
    // The rest of the page keeps working.
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Overview' })).toBeVisible();

    fail = false;
    await failed.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('card-shot_map')).toHaveAttribute('data-state', 'ready');
  });

  test('an unknown player is a not-found page', async ({ page }) => {
    const response = await page.goto('/players/99999999');
    expect(response?.status()).toBe(404);
  });
});
