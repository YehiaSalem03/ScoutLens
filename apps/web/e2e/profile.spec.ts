import { expect, test, type Page } from '@playwright/test';

/** Opens the profile of the first search result (fixture data: figures are synthetic). */
async function openFirstProfile(page: Page) {
  await page.goto('/?minMinutes=0');
  const rows = page.getByTestId('player-row');
  await expect(rows.first()).toBeVisible();
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/players\/\d+/);
  // The route shows its loading screen first; the page is ready once its own heading is there.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // The click scrolled the list; the new page starts at the top, as a visitor's would.
  await page.evaluate(() => window.scrollTo(0, 0));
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
    await failed.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByTestId('card-shot_map')).toHaveAttribute('data-state', 'ready');
  });

  test('an unknown player is a not-found page', async ({ page }) => {
    await page.goto('/players/99999999');
    // A route with a loading screen streams, so the status is already 200 when the not-found
    // page arrives. The page says so and tells crawlers to skip it.
    await expect(page.getByText(/not found/i).first()).toBeVisible();
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/);
  });
});
