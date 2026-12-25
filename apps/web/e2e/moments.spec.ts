import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { hydrated } from './hydration';

/**
 * Key moments on the synthetic fixture: match 9000001 has three goals (one a penalty) and one
 * other chance won high up the pitch, and none of them is a counter-attack.
 */
const PATH = '/matches/9000001/replay';

const list = (page: Page) => page.getByRole('list', { name: 'Moments' });
const selected = (page: Page) => list(page).getByRole('button', { pressed: true });
const position = (page: Page) => page.getByTestId('moment-position');

/** Opens the page and waits until the moments can be used. */
async function open(page: Page, query = '') {
  await page.goto(PATH + query);
  await hydrated(selected(page));
}

const sideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('Key moments', () => {
  test('lists the moments with filter counts and opens the first goal', async ({ page }) => {
    await open(page);
    const filters = page.getByRole('group', { name: 'Filter moments' });
    await expect(filters.getByRole('button', { name: 'All 4' })).toBeVisible();
    await expect(filters.getByRole('button', { name: 'Goals 3' })).toBeVisible();
    await expect(filters.getByRole('button', { name: /Counter-attacks/ })).toHaveCount(0);
    await expect(list(page).getByRole('button')).toHaveCount(4);
    await expect(selected(page)).toContainText('GOAL');
    await expect(position(page)).toContainText('Whole move');
    await expect(page.getByTestId('moment-header')).toContainText('Won high');

    await filters.getByRole('button', { name: 'Set pieces 1' }).click();
    await expect(list(page).getByRole('button')).toHaveCount(1);
    await expect(selected(page)).toContainText('Penalty');
    await expect(page.getByTestId('moment-header')).toContainText('Penalty');
    await expect(page).toHaveURL(/\?moment=\d+/);
  });

  test('keeps the chosen moment in the URL and falls back from an unknown one', async ({
    page,
  }) => {
    await open(page);
    const first = await selected(page).innerText();
    await list(page).getByRole('button').last().click();
    await expect(page).toHaveURL(/\?moment=\d+/);
    const last = await selected(page).innerText();
    expect(last).not.toBe(first);
    await page.reload();
    await expect(selected(page)).toHaveText(last, { useInnerText: true });

    await open(page, '?moment=999999');
    await expect(selected(page)).toHaveText(first, { useInnerText: true });
  });

  test('plays and steps a move by keyboard without opening a stream', async ({ page }) => {
    let streams = 0;
    page.on('request', (request) => {
      if (/\/api\/matches\/\d+\/replay/.test(request.url())) streams += 1;
    });
    await open(page);
    const next = page.getByRole('button', { name: 'Next', exact: true });
    await next.focus();
    await page.keyboard.press('Enter');
    await expect(position(page)).toHaveText('Step 1 of 2');
    await expect(page.getByTestId('moment-announcement')).toContainText('Step 1 of 2');
    await expect(page.getByTestId('moment-positions').filter({ visible: true })).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(position(page)).toHaveText('Step 2 of 2');
    // The button at the end of the move keeps the focus.
    await expect(next).toBeFocused();
    await expect(page.getByTestId('moment-positions').filter({ visible: true })).toHaveCount(1);
    await expect(page.getByText("Players' positions are known only at the shot.")).toBeVisible();

    await page.getByRole('button', { name: 'Play the move' }).focus();
    await page.keyboard.press('Enter');
    await expect(position(page)).toHaveText('Step 1 of 2');
    await expect(position(page)).toHaveText('Step 2 of 2');
    await expect(page.getByRole('button', { name: 'Play the move' })).toBeVisible();
    expect(streams).toBe(0);
  });

  test('steps with nothing moving under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(position(page)).toHaveText('Step 1 of 2');
    await expect
      .poll(() =>
        page.evaluate(
          () => document.getAnimations().filter((a) => a.playState === 'running').length,
        ),
      )
      .toBe(0);
  });

  test('fits a phone, with the pitch upright and no sideways scroll', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    const pitch = page
      .getByTestId('moment-story')
      .getByRole('img', { name: /ending in/ })
      .filter({ visible: true });
    await expect(pitch).toHaveCount(1);
    const box = await pitch.boundingBox();
    expect(box!.height).toBeGreaterThan(box!.width);
    expect(await sideScroll(page)).toBeLessThanOrEqual(0);
  });

  for (const theme of ['dark', 'light'] as const) {
    test(`has no axe violations in the ${theme} theme`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.addInitScript((t) => localStorage.setItem('scoutlens-theme', t), theme);
      await open(page);
      await page.getByRole('button', { name: 'Previous' }).click();
      await page.getByText('Players at the shot').click();
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(
        results.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
        ),
      ).toEqual([]);
    });
  }
});
