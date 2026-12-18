import { expect, test, type Page } from '@playwright/test';

/**
 * The top bar decides what to show from its own width, not the window's. The window includes the
 * scrollbar and the bar does not, and a headless browser hides scrollbars by default, so these
 * tests run with classic ones, as a desktop browser has: with them, a 1440 px window has a 1425 px
 * bar, which is what used to push the page 5 to 8 px sideways.
 */
test.use({
  launchOptions: {
    ignoreDefaultArgs: ['--hide-scrollbars'],
    args: ['--disable-features=OverlayScrollbar'],
  },
});

const sideways = (page: Page) =>
  page.evaluate(() => {
    const de = document.documentElement;
    const bar = document.querySelector('header');
    return {
      page: de.scrollWidth - de.clientWidth,
      bar: bar ? bar.scrollWidth - bar.clientWidth : 0,
    };
  });

for (const width of [375, 768, 1440]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const path of ['/', '/teams', '/matches', '/compare', '/shortlist', '/squad-lab']) {
      test(`${path} has no sideways scroll`, async ({ page }) => {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        expect(await sideways(page)).toEqual({ page: 0, bar: 0 });
      });
    }
  });
}

test('the bar never overflows at any window width from 320 to 1920 px', async ({ page }) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const over: string[] = [];
  for (let width = 320; width <= 1920; width += 8) {
    await page.setViewportSize({ width, height: 900 });
    const s = await sideways(page);
    if (s.page > 0 || s.bar > 0) over.push(`${width}px: page +${s.page}, bar +${s.bar}`);
  }
  expect(over).toEqual([]);
});

test('shows the screens in the bar when they fit and in the menu when they do not', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/teams');
  const nav = page.getByRole('navigation', { name: 'Primary' });
  await expect(nav.getByRole('link', { name: 'How it works' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeHidden();

  await page.setViewportSize({ width: 1100, height: 900 });
  await expect(nav).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible();
});

test('a yellow bar marks the current screen and slides to the next one', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/teams');
  const nav = page.getByRole('navigation', { name: 'Primary' });
  const bar = page.getByTestId('nav-bar');
  await expect(bar).toHaveCount(1);
  await expect(nav.getByRole('link', { name: 'Teams' }).getByTestId('nav-bar')).toHaveCount(1);

  await nav.getByRole('link', { name: 'Matches' }).click();
  await expect(page).toHaveURL(/\/matches/);
  await expect(bar).toHaveCount(1);
  await expect(nav.getByRole('link', { name: 'Matches' }).getByTestId('nav-bar')).toHaveCount(1);
});

test('the bar is glass and its hairline brightens once the page scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const header = page.locator('header').first();
  await expect(header).toHaveCSS('backdrop-filter', 'blur(12px)');
  await expect(header).toHaveAttribute('data-scrolled', 'false');
  const before = await header.evaluate((el) => getComputedStyle(el).borderBottomColor);
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect(header).toHaveAttribute('data-scrolled', 'true');
  await expect
    .poll(() => header.evaluate((el) => getComputedStyle(el).borderBottomColor))
    .not.toBe(before);
});
