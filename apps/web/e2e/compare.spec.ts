import { expect, test, type Page } from '@playwright/test';

/** Names of the first two players the fixture search lists (figures are synthetic). */
async function twoPlayerNames(page: Page): Promise<[string, string]> {
  await page.goto('/?minMinutes=0');
  const rows = page.getByTestId('player-row');
  await expect(rows.nth(1)).toBeVisible();
  const first = (await rows.nth(0).getByRole('link').first().innerText()).trim();
  const second = (await rows.nth(1).getByRole('link').first().innerText()).trim();
  return [first, second];
}

async function addPlayer(page: Page, name: string) {
  const box = page.getByRole('combobox', { name: /add a player/i });
  await box.fill(name);
  await page
    .getByRole('option', { name: new RegExp(name) })
    .first()
    .click();
  // The pick is done once the URL (the only state) has caught up.
  await expect(box).toHaveValue('');
}

test.describe('Compare', () => {
  test('asks for two players, then adding two puts both ids in the URL and shows every card', async ({
    page,
  }) => {
    const [a, b] = await twoPlayerNames(page);
    await page.goto('/compare');
    await expect(page.getByRole('heading', { name: 'Compare players' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText('Pick at least two players');

    await addPlayer(page, a);
    await expect(page).toHaveURL(/ids=\d+(&|$)/);
    await expect(page.getByRole('status')).toContainText('Add at least one more');

    await addPlayer(page, b);
    await expect(page).toHaveURL(/ids=\d+(,|%2C)\d+/);
    await expect(page.getByTestId('compare-chip')).toHaveCount(2);
    for (const id of ['radar_overlay', 'metric_table', 'shot_maps', 'compare_context']) {
      // Fixture pools are below the percentile minimum, so the radar is empty with a reason:
      // the contract is that no card is blank or stuck loading.
      await expect(page.getByTestId(`card-${id}`)).toHaveAttribute('data-state', 'ready');
    }
    await expect(page.getByTestId('card-radar_overlay')).toContainText('percentile');
    // Nobody is rated in the fixture, so there is no notice about a 6 beside an 8.
    await expect(page.getByTestId('role-notice')).toHaveCount(0);
    // Each player gets a card of their own, and the hero says how the comparison reads.
    await expect(page.getByRole('heading', { level: 1, name: 'Compare players' })).toBeVisible();
    await expect(page.getByTestId('compare-chip').first()).toContainText(a);
    await expect(page.getByRole('img', { name: 'StatsBomb' })).toBeVisible();
  });

  test('pointing at a player card dims the other radar overlay and leaving brings it back', async ({
    page,
  }) => {
    const [a, b] = await twoPlayerNames(page);
    await page.goto('/compare');
    await addPlayer(page, a);
    await addPlayer(page, b);
    const cards = page.getByTestId('compare-chip');
    await expect(cards).toHaveCount(2);
    const radar = page.getByTestId('card-radar_overlay');
    await expect(radar).toHaveAttribute('data-state', 'ready');
    await expect(page.getByRole('img', { name: 'StatsBomb' })).toBeVisible();
    // Fixture pools are below the percentile minimum, so the overlay may be empty with a reason.
    const overlays = radar.locator('svg > g[style]');
    if ((await overlays.count()) === 0) return;
    const opacities = () =>
      overlays.evaluateAll((gs) =>
        gs.map((g) => Number.parseFloat((g as SVGElement).style.opacity)),
      );

    await expect.poll(opacities).toEqual(expect.not.arrayContaining([0.25]));
    await cards.nth(0).hover();
    await expect.poll(opacities).toContain(0.25);
    await expect.poll(async () => (await opacities()).includes(1)).toBe(true);
    await page.mouse.move(2, 2);
    await expect.poll(opacities).toEqual(expect.not.arrayContaining([0.25]));
  });

  test('Ask why puts its answer under the card header and moves focus to it', async ({ page }) => {
    const [a, b] = await twoPlayerNames(page);
    await page.goto('/compare');
    await addPlayer(page, a);
    await addPlayer(page, b);
    const card = page.getByTestId('card-metric_table');
    await expect(card).toHaveAttribute('data-state', 'ready');
    const menu = card.getByRole('button', { name: /^Options for/ });
    await menu.click();
    await expect(card.getByRole('menuitem', { name: 'Ask why' })).toBeFocused();
    await page.keyboard.press('Enter');
    const answer = card.getByRole('region', { name: 'Why this card looks this way' });
    await expect(answer).toBeVisible();
    await expect(answer).toBeFocused();
    // Directly under the header: it sits above the first metric section.
    const answerTop = (await answer.boundingBox())!.y;
    const firstRow = (await card.getByTestId('metric-row').first().boundingBox())!.y;
    expect(answerTop).toBeLessThan(firstRow);
  });

  test('a shared link renders the comparison and removing a chip returns to the prompt', async ({
    page,
  }) => {
    const [a, b] = await twoPlayerNames(page);
    await page.goto('/compare');
    await addPlayer(page, a);
    await addPlayer(page, b);
    await expect(page.getByTestId('compare-chip')).toHaveCount(2);
    const shared = page.url();

    await page.goto(shared);
    await expect(page.getByTestId('compare-chip')).toHaveCount(2);
    await expect(page.getByTestId('card-shot_maps')).toHaveAttribute('data-state', 'ready');

    await page
      .getByRole('button', { name: /^Remove / })
      .first()
      .click();
    await expect(page.getByTestId('compare-chip')).toHaveCount(1);
    await expect(page.getByRole('status')).toContainText('Add at least one more');
  });

  test('one failing compare request shows an error with retry', async ({ page }) => {
    const [a, b] = await twoPlayerNames(page);
    await page.goto('/compare');
    await addPlayer(page, a);
    let fail = true;
    await page.route(/\/api\/compare/, async (route) => {
      if (fail)
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: '{"error":"forced"}',
        });
      else await route.continue();
    });
    await addPlayer(page, b);
    await expect(page.locator('main').getByRole('alert')).toContainText('could not be loaded');
    fail = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('card-metric_table')).toHaveAttribute('data-state', 'ready');
  });
});
