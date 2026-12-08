import { expect, test } from '@playwright/test';

test.describe('Home', () => {
  test('renders page 1 from the server with the attribution footer', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    await expect(page.getByRole('heading', { name: 'Find a player' })).toBeVisible();
    await expect(page.getByTestId('player-row').first()).toBeVisible();
    await expect(page.getByRole('img', { name: 'StatsBomb' })).toBeVisible();
  });

  test('search narrows the list and a row click opens the profile route', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    const rows = page.getByTestId('player-row');
    await expect(rows.first()).toBeVisible();
    const firstName = (await rows.first().getByRole('link').first().innerText()).trim();
    const surname = firstName.split(/\s+/).at(-1) ?? firstName;

    await page.getByRole('searchbox', { name: 'Search players' }).fill(surname);
    await expect(page).toHaveURL(new RegExp(`q=${encodeURIComponent(surname)}`));
    await expect(rows.first()).toContainText(surname);

    await rows.first().click();
    await expect(page).toHaveURL(/\/players\/\d+/);
  });

  test('an impossible filter explains itself', async ({ page }) => {
    await page.goto('/?q=zzzzzzzz');
    await expect(page.getByRole('status')).toContainText('match these filters');
  });
});
