import { expect, test, type Page } from '@playwright/test';

/** Opens the first search result's profile and adds that player to the shortlist (fixture data). */
async function addFirstPlayer(page: Page): Promise<string> {
  await page.goto('/?minMinutes=0');
  const rows = page.getByTestId('player-row');
  await expect(rows.first()).toBeVisible();
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/players\/\d+/);
  const name = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
  await page.getByRole('button', { name: /^Add to shortlist/ }).click();
  await expect(page.getByRole('link', { name: 'On your shortlist' })).toBeVisible();
  return name;
}

test.describe('Shortlist', () => {
  test('a player added from the profile appears on the board and survives a reload', async ({
    page,
  }) => {
    const name = await addFirstPlayer(page);
    await page.getByRole('link', { name: 'Shortlist' }).first().click();
    await expect(page).toHaveURL(/\/shortlist/);
    const watching = page.getByTestId('column-watching');
    await expect(watching.getByText(name)).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('column-watching').getByText(name)).toBeVisible();
  });

  test('moves a card to the next stage with the keyboard alone', async ({ page }) => {
    const name = await addFirstPlayer(page);
    await page.goto('/shortlist');
    const handle = page.getByTestId('column-watching').getByTestId('drag-handle').first();
    await handle.focus();
    // Each step waits for dnd-kit's spoken announcement, which is also what a screen reader hears.
    await page.keyboard.press('Space');
    await expect(page.getByRole('status').filter({ hasText: /is over Watching/ })).toHaveCount(1);
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('status').filter({ hasText: /is over Analysing/ })).toHaveCount(1);
    await page.keyboard.press('Space');
    await expect(page.getByTestId('column-analysing').getByText(name)).toBeVisible();
    await expect(page.getByTestId('column-watching').getByText(name)).toHaveCount(0);
  });

  test('says so on load when browser storage is blocked', async ({ page }) => {
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('blocked', 'SecurityError');
      };
    });
    await page.goto('/shortlist');
    await expect(page.getByTestId('storage-banner')).toContainText('kept in memory only');
    await expect(page.getByText('Your shortlist is empty.')).toBeVisible();
  });

  test('shows the banner as soon as a change cannot be saved', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    await page.getByTestId('player-row').first().getByRole('link').first().click();
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('blocked', 'SecurityError');
      };
    });
    await page.getByRole('button', { name: /^Add to shortlist/ }).click();
    // The in-page link is a client-side navigation, so the in-memory entry survives it.
    await page.getByRole('link', { name: 'On your shortlist' }).click();
    await expect(page.getByTestId('storage-banner')).toContainText('kept in memory only');
    await expect(page.getByTestId('shortlist-card')).toHaveCount(1);
  });

  test('removes a card with a quiet icon and brings it back with Undo', async ({ page }) => {
    const name = await addFirstPlayer(page);
    await page.goto('/shortlist');
    await expect(page.getByTestId('column-watching').getByText(name)).toBeVisible();
    await page.getByRole('button', { name: `Remove ${name} from the shortlist` }).click();
    await expect(page.getByTestId('shortlist-card')).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('column-watching').getByText(name)).toBeVisible();
  });

  test('opens the inline editor and moves the stage from it', async ({ page }) => {
    const name = await addFirstPlayer(page);
    await page.goto('/shortlist');
    await page.getByRole('button', { name: `Edit ${name}` }).click();
    await page.getByLabel('Stage').selectOption('analysing');
    await expect(page.getByTestId('column-analysing').getByText(name)).toBeVisible();
  });
});
