import { expect, test } from '@playwright/test';

/** A dashboard with a weak centre-back group: the fixture DB has no position strength (pools too small). */
const card = (over: Record<string, unknown>) => ({
  title: '',
  subtitle: '',
  labels: [],
  series: [],
  kpis: [],
  rows: [],
  insight: '',
  insight_source: 'deterministic',
  insight_basis: [],
  caveats: [],
  has_data: true,
  empty_reason: null,
  period_scope: 'snapshot',
  meta: {},
  ...over,
});

const SYNTHETIC_DASHBOARD = {
  view: 'team',
  period_applied_to: 1,
  failed_charts: [],
  charts: [
    card({
      id: 'weak_positions',
      title: 'Position strength',
      type: 'bar',
      rows: [
        { position_group: 'CB', label: 'Centre-back', weighted_percentile: 9, minutes: 2400, status: 'weak', outlier: true, search: { pos: 'CB' } },
        { position_group: 'ST', label: 'Striker', weighted_percentile: 70, minutes: 1800, status: 'typical', outlier: false, search: { pos: 'ST' } },
      ],
    }),
  ],
};

test.describe('Teams', () => {
  test('league table leads to a team page with the headline, bridge and placeholder tabs', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Teams' }).click();
    await expect(page).toHaveURL(/\/teams/);
    await expect(page.getByRole('heading', { level: 1, name: 'Teams' })).toBeVisible();
    const rows = page.getByTestId('team-row');
    await expect(rows.first()).toContainText('Synthetic FC Alpha');
    await rows.first().getByRole('link').click();

    await expect(page).toHaveURL(/\/teams\/\d+/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Synthetic FC Alpha');
    await expect(page.getByTestId('headline-figure')).toBeVisible();
    // The bridge closes on screen: its last bar is the goal difference.
    await expect(page.getByRole('img', { name: /in total/ })).toBeVisible();

    await page.getByRole('link', { name: 'What-if' }).click();
    await expect(page.getByTestId('tab-whatif')).toContainText('Not available yet');
    await page.getByRole('link', { name: 'Investigate' }).click();
    // Investigate is live now; with no provider key configured it still answers (AI off, said plainly).
    await expect(page.getByTestId('tab-investigate')).toContainText('step by step');
    // The real NDJSON stream through the proxy: with no provider key the first answer line says the AI is off.
    await page.getByRole('button', { name: 'Investigate', exact: true }).click();
    await expect(page.getByTestId('investigate-answer')).toContainText('not available');

    await page.getByRole('link', { name: 'Insights' }).click();
    // Fixture pools are too small for position strength: the card says why rather than staying blank.
    await expect(page.getByTestId('card-weak_positions')).toContainText('No position group is scored');
  });

  test('a weak position leads to the player search pre-filtered to that position', async ({ page }) => {
    await page.route('**/api/teams/*/dashboard*', (route) => route.fulfill({ json: SYNTHETIC_DASHBOARD }));
    await page.goto('/teams');
    await page.getByTestId('team-row').first().getByRole('link').click();
    await page.getByRole('link', { name: 'Insights' }).click();
    await page.getByRole('link', { name: /Search for Centre-back players/ }).click();
    await expect(page).toHaveURL(/pos=CB/);
    await expect(page.getByRole('combobox', { name: 'Position' })).toHaveValue('CB');
  });

  test('an unknown team is a 404', async ({ page }) => {
    const response = await page.goto('/teams/999999');
    expect(response?.status()).toBe(404);
  });
});
