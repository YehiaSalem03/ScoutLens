import { expect, test, type Page } from '@playwright/test';
import { CASE_STUDY_PATH } from '../lib/repo-url';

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
  // Its pinned story is long on purpose, but all of it is in the body, so the same rule holds.
  CASE_STUDY_PATH,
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
  await expect(page.getByRole('button', { name: 'Watch the full match' })).toBeVisible();
  await expect(page.getByRole('button', { name: '5×' })).toHaveAttribute('aria-pressed', 'true');
  await expectNoEmptyScroll(page);
});

/** D1: the StatsBomb logo (a licence requirement) was near-white on white in the light theme. */
for (const theme of ['light', 'dark'] as const) {
  test(`the footer StatsBomb logo is visible in the ${theme} theme`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('scoutlens-theme', t), theme);
    await page.goto('/teams');
    const logo = page.getByRole('contentinfo').getByRole('img', { name: 'StatsBomb' });
    await expect(logo).toBeVisible();
    // The logo is an inline SVG in currentColor: its text colour must contrast with what is behind it.
    const [fg, bg] = await logo.evaluate((el) => {
      const rgb = (c: string) => (c.match(/\d+(\.\d+)?/g) ?? []).slice(0, 4).map(Number);
      let node: Element | null = el;
      let back = [0, 0, 0, 0];
      while (node) {
        const c = rgb(getComputedStyle(node).backgroundColor);
        if (c.length === 3 || (c[3] ?? 1) > 0) {
          back = c;
          break;
        }
        node = node.parentElement;
      }
      return [rgb(getComputedStyle(el).color), back];
    });
    const lum = (c: number[]) => {
      const [r, g, b] = c.slice(0, 3).map((v) => {
        const x = (v ?? 0) / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      }) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [hi, lo] = [Math.max(lum(fg!), lum(bg!)), Math.min(lum(fg!), lum(bg!))];
    expect((hi + 0.05) / (lo + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
}
