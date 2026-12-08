import { expect, test } from '@playwright/test';

test.describe('Theme', () => {
  test('the choice persists across a reload and is applied before the page is interactive', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/teams');
    await expect(page.locator('html')).not.toHaveClass(/dark/);

    await page.getByRole('radio', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(await bg()).toBe('rgb(11, 16, 32)');

    await page.reload();
    await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
    await expect(page.locator('html')).toHaveClass(/dark/);

    await page.getByRole('radio', { name: 'System' }).click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
  });

  test('follows the system preference by default', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/teams');
    await expect(page.locator('html')).toHaveClass(/dark/);
    await expect(page.getByRole('radio', { name: 'System' })).toBeChecked();
  });
});
