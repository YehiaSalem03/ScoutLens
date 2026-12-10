import { expect, test, type Page } from '@playwright/test';

/**
 * A6: an off-screen element used to stretch every page ~3,500 px below its content (document
 * 5,776 px vs body 2,249 px). The assertion is "the document is about as tall as the body".
 */
async function expectNoEmptyScroll(page: Page) {
  await page.waitForLoadState('networkidle');
  const { doc, body } = await page.evaluate(() => ({
    doc: document.documentElement.scrollHeight,
    body: document.body.getBoundingClientRect().height,
  }));
  const viewport = page.viewportSize()?.height ?? 0;
  expect(doc, `document ${doc}px vs body ${body}px`).toBeLessThanOrEqual(
    Math.max(body, viewport) + 40,
  );
}

for (const path of [
  '/?minMinutes=0',
  '/teams',
  '/compare',
  '/shortlist',
  '/squad-lab',
  '/matches',
]) {
  test(`${path} has no scrollable empty space below the content`, async ({ page }) => {
    await page.goto(path);
    await expectNoEmptyScroll(page);
  });
}

test('a profile, a team page and a replay have no scrollable empty space', async ({ page }) => {
  await page.goto('/?minMinutes=0');
  await page.getByTestId('player-row').first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/players\/\d+/);
  await expect(page.getByTestId('card-radar')).toBeVisible();
  await expectNoEmptyScroll(page);
  // A table ignores the 1px clip of `sr-only`, so a long hidden data table used to push the page
  // taller; hidden tables are wrapped in a clipping block instead.
  await expect(page.locator('table.sr-only')).toHaveCount(0);

  await page.goto('/teams');
  await page.getByTestId('team-row').first().getByRole('link').click();
  await expect(page).toHaveURL(/\/teams\/\d+/);
  await expect(page.getByTestId('headline-figure')).toBeVisible();
  await expectNoEmptyScroll(page);

  await page.goto('/matches');
  await page.getByTestId('match-row').first().getByRole('link').click();
  await expect(page).toHaveURL(/\/replay/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByLabel('Speed')).toHaveValue('5');
  await expectNoEmptyScroll(page);
});
