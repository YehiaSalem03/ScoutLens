import { expect, test } from '@playwright/test';

/**
 * The whole scouting journey the plan promises (PLAN section 15 step 5), on the synthetic fixture:
 * search, open a profile, compare with a second player, see the similar-players screen, shortlist
 * the player and print the report. Every step goes through the UI's own links, so a broken link
 * between two screens fails here even when each screen passes on its own. The AI layer is not
 * built yet, so there is no AI-off variant to run; phase 6b adds one.
 */
test('search, profile, compare, similar, shortlist, report', async ({ page }) => {
  // 1. Search: the fixture lists synthetic players; remember the first two.
  await page.goto('/?minMinutes=0');
  const rows = page.getByTestId('player-row');
  await expect(rows.nth(1)).toBeVisible();
  const second = (await rows.nth(1).getByRole('link').first().innerText()).trim();
  await rows.first().getByRole('link').first().click();

  // 2. Profile.
  await expect(page).toHaveURL(/\/players\/\d+/);
  const name = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
  await expect(page.getByTestId('card-radar')).toHaveAttribute('data-state', 'ready');
  const profileUrl = page.url();

  // 3. Compare: the profile link carries this player; add the second one.
  await page.getByRole('main').getByRole('link', { name: 'Compare', exact: true }).first().click();
  await expect(page).toHaveURL(/\/compare\?ids=\d+/);
  const box = page.getByRole('combobox', { name: /add a player/i });
  await box.fill(second);
  await page
    .getByRole('option', { name: new RegExp(second) })
    .first()
    .click();
  await expect(page.getByTestId('compare-chip')).toHaveCount(2);
  await expect(page.getByTestId('card-metric_table')).toHaveAttribute('data-state', 'ready');

  // 4. Similar: back on the profile, open the similar-players screen.
  await page.goto(profileUrl);
  await page.getByRole('tab', { name: 'Similar' }).click();
  await page.getByRole('link', { name: 'See all similar players' }).click();
  await expect(page).toHaveURL(/\/players\/\d+\/similar/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(`Players similar to ${name}`);
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name }).click();
  await expect(page).toHaveURL(/\/players\/\d+/);

  // 5. Shortlist: add, then find the player on the board.
  await page
    .getByRole('button', { name: /^Add to shortlist/ })
    .first()
    .click();
  await expect(page.getByRole('link', { name: 'On your shortlist' }).first()).toBeVisible();
  await page.getByRole('link', { name: 'Shortlist', exact: true }).first().click();
  await expect(page).toHaveURL(/\/shortlist/);
  await expect(page.getByTestId('column-watching').getByText(name)).toBeVisible();

  // 6. Report: from the profile, the print view carries the player, the attribution and the date.
  await page.goto(profileUrl);
  await page.getByRole('tab', { name: 'Report' }).click();
  await page.getByRole('link', { name: 'Print report' }).click();
  await expect(page).toHaveURL(/\/players\/\d+\/report/);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  const footer = page.locator('#content').getByTestId('report-attribution');
  await expect(footer).toContainText('Data provided by StatsBomb');
  await expect(footer).toContainText(/Generated \d{4}-\d{2}-\d{2}/);
});
