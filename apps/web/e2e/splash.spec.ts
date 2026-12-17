import { expect, test, type Page } from '@playwright/test';

/** The header glass and the splash overlay, as the page sees them. */
const overlay = (page: Page) => page.locator('[data-splash]');
const headerGlass = (page: Page) => page.getByRole('banner').locator('[data-brand-target]').first();

for (const viewport of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 375, height: 800 },
]) {
  test.describe(`${viewport.name} splash`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('plays on ?splash=1, then the header glass is in place', async ({ page }) => {
      await page.goto('/?splash=1');
      await expect(overlay(page)).toBeVisible();
      await expect(page.locator('html')).toHaveClass(/splash-running/);

      await expect(overlay(page)).toHaveCount(0, { timeout: 2500 });
      await expect(page.locator('html')).toHaveClass(/splash-done/);
      await expect(headerGlass(page)).toBeVisible();
      await expect(page.locator('html')).not.toHaveClass(/splash-running/);

      // The splash flew to the header glass: a second, identical mark never lingers.
      await expect(page.locator('[data-brand-mark]')).toHaveCount(1);
    });

    test('lands on the header glass', async ({ page }) => {
      await page.goto('/?splash=1');
      await expect(overlay(page)).toBeVisible();
      // Right before the end the flying mark sits over the header glass (within 2 px).
      const landed = await page.evaluate(async () => {
        const rect = (el: Element) => el.getBoundingClientRect();
        const target = document.querySelector('[data-brand-target]');
        const mark = document.querySelector('[data-splash-mark]');
        if (!target || !mark) return null;
        const goal = rect(target);
        let last = rect(mark);
        await new Promise<void>((resolve) => {
          const tick = () => {
            const m = document.querySelector('[data-splash-mark]');
            if (!m) return resolve();
            last = rect(m);
            requestAnimationFrame(tick);
          };
          tick();
        });
        return {
          dx: Math.abs(last.left + last.width / 2 - (goal.left + goal.width / 2)),
          dy: Math.abs(last.top + last.height / 2 - (goal.top + goal.height / 2)),
          dw: Math.abs(last.width - goal.width),
        };
      });
      expect(landed).not.toBeNull();
      expect(landed!.dx).toBeLessThanOrEqual(2);
      expect(landed!.dy).toBeLessThanOrEqual(2);
      expect(landed!.dw).toBeLessThanOrEqual(2);
    });

    test('a key press skips it at once', async ({ page }) => {
      await page.goto('/?splash=1');
      await expect(overlay(page)).toBeVisible();
      await page.keyboard.press('Space');
      await expect(overlay(page)).toHaveCount(0, { timeout: 500 });
      await expect(headerGlass(page)).toBeVisible();
    });

    test('shows no splash on a second load in the same session', async ({ page }) => {
      // Look like a real visitor: automated browsers are skipped before the session flag matters.
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => false });
      });
      await page.goto('/');
      await expect(overlay(page)).toBeVisible();
      await page.keyboard.press('Space');
      await expect(overlay(page)).toHaveCount(0);
      expect(await page.evaluate(() => sessionStorage.getItem('scoutlens-splash'))).toBe('1');

      await page.reload();
      await expect(page.locator('html')).toHaveClass(/splash-skip/);
      await expect(overlay(page)).toBeHidden();
      await expect(headerGlass(page)).toBeVisible();
    });
  });
}

test('is skipped for automated browsers without ?splash=1', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/splash-skip/);
  await expect(overlay(page)).toBeHidden();
  await expect(headerGlass(page)).toBeVisible();
});
