import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Automated WCAG 2 A/AA checks on the four key screens, in both themes. Automated checks cover
 * contrast, names, roles and landmarks, not everything: they back the manual review, they do not
 * replace it.
 */
const THEMES = ['light', 'dark'] as const;

async function profileUrl(page: Page): Promise<string> {
  await page.goto('/?minMinutes=0');
  await page.getByTestId('player-row').first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/players\/\d+/);
  return new URL(page.url()).pathname;
}

async function expectNoViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const summary = results.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
  );
  expect(summary).toEqual([]);
}

for (const scheme of THEMES) {
  test.describe(`axe, ${scheme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.addInitScript((s) => localStorage.setItem('scoutlens-theme', s), scheme);
    });

    test('Home', async ({ page }) => {
      await page.goto('/?minMinutes=0');
      await expect(page.getByTestId('player-row').first()).toBeVisible();
      await expectNoViolations(page);
    });

    test('Profile (every tab)', async ({ page }) => {
      const path = await profileUrl(page);
      await page.goto(path);
      await expect(page.getByTestId('card-radar')).toHaveAttribute('data-state', 'ready');
      await expectNoViolations(page);
      for (const tab of ['Pitch maps', 'Similar', 'Report']) {
        await page.getByRole('tab', { name: tab }).click();
        await expect(page.getByRole('tabpanel').first()).toBeVisible();
        await expectNoViolations(page);
      }
    });

    test('Team', async ({ page }) => {
      await page.goto('/teams');
      await page.getByTestId('team-row').first().getByRole('link').click();
      await expect(page.getByTestId('headline-figure')).toBeVisible();
      await expect(page.getByRole('img', { name: /in total/ })).toBeVisible();
      await expectNoViolations(page);
    });

    test('Compare', async ({ page }) => {
      await page.goto('/?minMinutes=0');
      const rows = page.getByTestId('player-row');
      await expect(rows.nth(1)).toBeVisible();
      await rows.nth(0).getByRole('checkbox').check();
      await rows.nth(1).getByRole('checkbox').check();
      await page.getByRole('link', { name: 'Compare selected' }).click();
      await expect(page.getByTestId('card-metric_table')).toHaveAttribute('data-state', 'ready');
      await expectNoViolations(page);
    });
  });
}
