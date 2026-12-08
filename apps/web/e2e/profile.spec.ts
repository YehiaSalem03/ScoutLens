import { expect, test, type Page } from '@playwright/test';

/** Opens the profile of the first search result (fixture data: figures are synthetic). */
async function openFirstProfile(page: Page) {
  await page.goto('/?minMinutes=0');
  const rows = page.getByTestId('player-row');
  await expect(rows.first()).toBeVisible();
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/players\/\d+/);
}

test.describe('Player profile', () => {
  test('renders the header, highlights and every card with its own state', async ({ page }) => {
    await openFirstProfile(page);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Highlights' })).toBeVisible();
    for (const id of ['radar', 'form_trend', 'key_metrics_table', 'similar_preview']) {
      // Fixture pools are below the percentile minimum, so some cards are empty with a reason:
      // the contract is that none of them is blank or stuck loading.
      await expect(page.getByTestId(`card-${id}`)).toHaveAttribute('data-state', 'ready');
    }
    await expect(page.getByRole('tab', { name: 'Shots' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('card-shot_map')).toHaveAttribute('data-state', 'ready');
    await expect(page.getByRole('img', { name: 'StatsBomb' })).toBeVisible();
  });

  test('pitch tabs load lazily and switch views', async ({ page }) => {
    const requested: string[] = [];
    page.on('request', (r) => {
      const m = /\/players\/\d+\/pitch\/(\w+)/.exec(r.url());
      if (m?.[1]) requested.push(m[1]);
    });
    await openFirstProfile(page);
    await expect(page.getByTestId('card-shot_map')).toHaveAttribute('data-state', 'ready');
    expect(requested).toEqual(['shots']);

    await page.getByRole('tab', { name: 'Passes' }).click();
    await expect(page.getByTestId('card-pass_map')).toHaveAttribute('data-state', 'ready');
    await page.getByRole('tab', { name: 'Touches' }).click();
    await expect(page.getByTestId('card-heatmap')).toHaveAttribute('data-state', 'ready');
    expect(new Set(requested)).toEqual(new Set(['shots', 'passes', 'touches']));
  });

  test('one failing card does not take the page down, and retry recovers it', async ({ page }) => {
    let fail = true;
    await page.route(/\/players\/\d+\/pitch\/shots/, async (route) => {
      if (fail) await route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"forced"}' });
      else await route.continue();
    });
    await openFirstProfile(page);

    const failed = page.getByTestId('card-shot_map');
    await expect(failed).toHaveAttribute('data-state', 'failed');
    await expect(failed.getByRole('alert')).toContainText('could not be built');
    // Neighbours keep working.
    await expect(page.getByTestId('card-key_metrics_table')).toHaveAttribute('data-state', 'ready');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    fail = false;
    await failed.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByTestId('card-shot_map')).toHaveAttribute('data-state', 'ready');
  });

  test('an unknown player is a not-found page', async ({ page }) => {
    const response = await page.goto('/players/99999999');
    expect(response?.status()).toBe(404);
  });
});
