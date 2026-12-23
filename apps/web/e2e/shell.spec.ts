import { expect, test, type Page } from '@playwright/test';
import { hydrated } from './hydration';

test.describe('desktop shell', () => {
  test('marks the current screen in the top nav and keeps the data version in the footer', async ({
    page,
  }) => {
    await page.goto('/teams');
    const nav = page.getByRole('navigation', { name: 'Primary' });
    await expect(nav.getByRole('link', { name: 'Teams' })).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link', { name: 'Players' })).not.toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByRole('banner').getByText(/^Data /)).toHaveCount(0);
    await expect(page.getByRole('contentinfo').getByTestId('data-version')).toBeVisible();
  });

  test('Ctrl+K searches players and opens a profile', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    const firstName = (
      await page.getByTestId('player-row').first().getByRole('link').first().innerText()
    ).trim();
    const surname = firstName.slice(0, 5);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.keyboard.press('Control+k');
    const box = page.getByRole('combobox', { name: /Search players/ });
    await expect(box).toBeFocused();
    await box.fill(surname);
    await expect(page.getByRole('group', { name: 'Players' })).toBeVisible();
    await expect(
      page.getByRole('dialog', { name: 'Search ScoutLens' }).getByRole('option').first(),
    ).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/players\/\d+/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('shortcuts: g then t goes to Teams, ? lists them, and letters typed in a field are ignored', async ({
    page,
  }) => {
    await page.goto('/matches');
    await page.keyboard.press('g');
    await page.keyboard.press('t');
    await expect(page).toHaveURL(/\/teams/);
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('/');
    const box = page.getByRole('combobox', { name: /Search players/ });
    await box.pressSequentially('gc');
    await expect(page).toHaveURL(/\/teams/);
  });

  test('the chat docks beside the content at 1440px and pushes it aside', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/teams');
    const main = page.getByRole('main');
    const before = (await main.boundingBox())?.width ?? 0;
    await page.getByRole('button', { name: 'Ask Scout Desk' }).click();
    const panel = page.getByRole('dialog', { name: 'Scout Desk' });
    await expect(panel).toBeVisible();
    await expect
      .poll(async () => (await main.boundingBox())?.width ?? 0)
      .toBeLessThan(before - 300);
    // The page behind it is still usable.
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Matches' })
      .click();
    await expect(page).toHaveURL(/\/matches/);
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
  });

  test('the match list filters by team and groups by gameweek', async ({ page }) => {
    await page.goto('/matches');
    const all = await page.getByTestId('match-row').count();
    expect(all).toBeGreaterThan(1);
    await expect(
      page.getByRole('heading', { level: 2, name: /^Gameweek \d+/ }).first(),
    ).toBeVisible();
    // Each fixture strip offers the replay: the Watch chip is there for pointer users.
    await expect(page.getByTestId('match-row').first()).toContainText('Watch');
    const select = page.getByLabel('Team');
    const first = (await select.locator('option').nth(1).textContent()) ?? '';
    await select.selectOption({ label: first });
    // The list is drawn on the server, so wait for it to catch up with the URL.
    await expect(page).toHaveURL(/team=\d+/);
    const rows = page.getByTestId('match-row');
    await expect
      .poll(async () => {
        const texts = await rows.allInnerTexts();
        return texts.length > 0 && texts.every((t) => t.includes(first));
      })
      .toBe(true);
    expect(await rows.count()).toBeGreaterThan(0);
  });
});

test.describe('phone shell (390 px)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the menu sheet opens from the menu button, slides up from the bottom and navigates', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: 'Primary' })).toHaveCount(0);
    await (await hydrated(page.getByRole('button', { name: 'Open menu' }))).click();
    const drawer = page.getByRole('dialog', { name: 'Menu' });
    await expect(drawer).toBeVisible();
    // The sheet springs up: poll until its bottom edge has settled on the screen's.
    await expect
      .poll(async () => {
        const box = await drawer.boundingBox();
        return (box?.y ?? 0) + (box?.height ?? 0);
      })
      .toBeGreaterThanOrEqual(844 - 1);
    await drawer.getByRole('link', { name: 'Teams' }).click();
    await expect(page).toHaveURL(/\/teams/);
    await expect(page.getByRole('dialog', { name: 'Menu' })).toHaveCount(0);
  });

  test('has no floating chat button over the page, and the top bar opens the chat', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Ask Scout Desk' })).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Ask Scout Desk' })).toBeVisible();
    const box = await page.getByRole('button', { name: 'Ask Scout Desk' }).boundingBox();
    expect(box?.y ?? 9999).toBeLessThan(80);
    const overflowBefore = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflowBefore, 'top bar fits a 390 px screen').toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Ask Scout Desk' }).click();
    await expect(page.getByRole('dialog', { name: 'Scout Desk' })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('search on a phone (375 px)', () => {
  test.use({ viewport: { width: 375, height: 740 } });

  test('a match row shows its score, and naming both teams finds it', async ({ page }) => {
    await page.goto('/matches');
    const team = (await page.getByLabel('Team').locator('option').nth(1).textContent()) ?? '';
    const search = page.getByRole('banner').getByRole('button', { name: 'Search' });
    await (await hydrated(search)).click();
    const dialog = page.getByRole('dialog', { name: 'Search ScoutLens' });
    const box = dialog.getByRole('combobox');
    await box.fill(team);
    const row = dialog.getByRole('group', { name: 'Matches' }).getByRole('option').first();
    const score = row.getByText(/\d+-\d+ · \d{1,2} \w{3} \d{4}/);
    await expect(score).toBeVisible();
    const inside = (await dialog.boundingBox())!;
    const at = (await score.boundingBox())!;
    expect(at.x).toBeGreaterThanOrEqual(inside.x);
    expect(at.x + at.width).toBeLessThanOrEqual(inside.x + inside.width);
    expect(await score.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

    const label = (await row.locator('span').first().innerText()).trim();
    const [home, away] = label.split(' v ');
    await box.fill(`${away} v ${home}`);
    await expect(dialog.getByRole('option', { name: new RegExp(label) }).first()).toBeVisible();
  });
});

test.describe('overlays loaded on first use', () => {
  /** Every script asked for from here on: what an overlay fetches the first time it is used. */
  const SCRIPTS = '**/_next/static/**/*.js';

  async function ready(page: Page) {
    await page.goto('/teams');
    await page.waitForLoadState('networkidle');
    await hydrated(page.getByRole('button', { name: 'Ask Scout Desk' }));
  }

  async function slowScripts(page: Page): Promise<() => number> {
    let held = 0;
    await page.route(SCRIPTS, async (route) => {
      held += 1;
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await route.continue();
    });
    return () => held;
  }

  test('a click on the chat button opens it once the panel arrives, and Escape goes back', async ({
    page,
  }) => {
    await ready(page);
    const held = await slowScripts(page);
    const button = page.getByRole('button', { name: 'Ask Scout Desk' });
    await button.click();
    const panel = page.getByRole('dialog', { name: 'Scout Desk' });
    await expect(panel).toBeVisible();
    expect(held(), 'the panel was not part of the page').toBeGreaterThan(0);
    await expect(page.getByLabel('Your question')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test('text typed while the search loads lands in the search box', async ({ page }) => {
    await ready(page);
    const held = await slowScripts(page);
    await page.keyboard.press('/');
    await page.keyboard.type('ka');
    const box = page.getByRole('combobox', { name: /Search players/ });
    await expect(box).toHaveValue('ka');
    await expect(box).toBeFocused();
    expect(held(), 'the search was not part of the page').toBeGreaterThan(0);
    await page.keyboard.type('n');
    await expect(box).toHaveValue('kan');
  });

  test('a panel that fails to arrive says so, and the next try loads it', async ({ page }) => {
    await ready(page);
    await page.route(SCRIPTS, (route) => route.abort());
    const button = page.getByRole('button', { name: 'Ask Scout Desk' });
    await button.click();
    await expect(page.getByText('That did not work. Try again.')).toBeVisible();
    await page.unroute(SCRIPTS);
    await button.click();
    await expect(page.getByRole('dialog', { name: 'Scout Desk' })).toBeVisible();
  });
});
