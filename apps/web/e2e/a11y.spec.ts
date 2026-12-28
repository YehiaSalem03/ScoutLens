import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { CASE_STUDY_PATH } from '../lib/repo-url';
import { hydrated } from './hydration';

/**
 * Automated WCAG 2 A/AA checks on every screen, in both themes. Automated checks cover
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
      // Reduced motion shows every page in its final state at once. Axe reads the blended colour of
      // anything still fading in, so a row or magnet mid-entrance fails contrast for a frame.
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await page.addInitScript((s) => localStorage.setItem('scoutlens-theme', s), scheme);
    });

    test('Home', async ({ page }) => {
      await page.goto('/?minMinutes=0');
      await expect(page.getByTestId('player-row').first()).toBeVisible();
      await expectNoViolations(page);
    });

    test('Case study (with every check open and a pick shown)', async ({ page }) => {
      await page.goto(CASE_STUDY_PATH);
      const pick = page.locator('#content [data-part="pick"] button').first();
      await hydrated(pick);
      await page.getByText('Show every check').click();
      await pick.focus();
      await expectNoViolations(page);
    });

    test('How it works (the models section)', async ({ page }) => {
      await page.goto('/how-it-works#models');
      await expect(page.getByTestId('model-nn')).toBeVisible();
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

    test('Similar', async ({ page }) => {
      const path = await profileUrl(page);
      await page.goto(`${path}/similar`);
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Players similar to');
      await expectNoViolations(page);
    });

    test('Report (an outfield player and a goalkeeper)', async ({ page }) => {
      for (const id of [90110, 90101]) {
        await page.goto(`/players/${id}/report`);
        await expect(page.locator('#content').getByTestId('report')).toBeVisible();
        // The report puts the page in its light palette once it hydrates; axe must not read it halfway.
        await expect(page.locator('html')).toHaveClass(/\bprint\b/);
        await expectNoViolations(page);
      }
    });

    test('The demo: the opening question, then a stop with a button to press', async ({ page }) => {
      const path = await profileUrl(page);
      const script = {
        route: 'scout',
        stops: [
          {
            id: 'report',
            href: path,
            target: 'report',
            act: 'press',
            press: 'report',
            open: 'report-tab',
            seconds: 25,
            facts: { pick: 'Player' },
          },
        ],
      };
      await page.route('**/demo/script*', (route) =>
        route.fulfill({ json: route.request().url().endsWith('scout') ? script : null }),
      );
      await page.goto('/?ask=1&minMinutes=0');
      const question = page.getByRole('dialog', { name: 'What’s your job today?' });
      await expect(question).toBeVisible();
      // The card is measured once it has stopped fading in.
      await question.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
      await expectNoViolations(page);
      await question.getByRole('button', { name: /^Scout/ }).click();
      const card = page.locator('[data-variant="corner"]');
      await expect(card).toHaveAccessibleName('One page for the manager');
      await expect(page.getByTestId('card-radar')).toHaveAttribute('data-state', 'ready');
      await expectNoViolations(page);
    });

    test('Teams', async ({ page }) => {
      await page.goto('/teams');
      await expect(page.getByTestId('team-row').first()).toBeVisible();
      await expectNoViolations(page);
    });

    test('Matches and Replay', async ({ page }) => {
      await page.goto('/matches');
      const rows = page.getByTestId('match-row');
      await expect(rows.first()).toBeVisible();
      await expectNoViolations(page);
      await rows.first().getByRole('link').click();
      await expect(page).toHaveURL(/\/matches\/\d+\/replay/);
      await expect(page.getByRole('button', { name: 'Watch the full match' })).toBeVisible();
      await expectNoViolations(page);
    });

    test('Shortlist (empty and with a player)', async ({ page }) => {
      await page.goto('/shortlist');
      await expect(page.getByRole('heading', { level: 1, name: 'Shortlist' })).toBeVisible();
      await expectNoViolations(page);
      await page.goto('/?minMinutes=0');
      await page.getByTestId('player-row').first().getByRole('link').first().click();
      await page
        .getByRole('button', { name: /^Add to shortlist/ })
        .first()
        .click();
      await page.getByRole('link', { name: 'On your shortlist' }).first().click();
      await expect(page.getByTestId('shortlist-card')).toHaveCount(1);
      await page.getByRole('button', { name: /^Edit / }).click();
      await expectNoViolations(page);
    });

    test('Squad lab (empty, with a team, with the example swap)', async ({ page }) => {
      await page.goto('/squad-lab');
      await expect(page.getByText('Choose a team to start')).toBeVisible();
      await expectNoViolations(page);
      await page.goto('/squad-lab?team=901');
      await expect(page.getByTestId('slot-GK1').first()).toBeVisible();
      await expectNoViolations(page);
      await page.goto('/squad-lab?team=901&example=1');
      await expect(page.getByTestId('slot-GK1').first()).toBeVisible();
      await expectNoViolations(page);
    });
  });
}
