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
        {
          position_group: 'CB',
          label: 'Centre-back',
          weighted_percentile: 9,
          minutes: 2400,
          status: 'weak',
          outlier: true,
          search: { pos: 'CB' },
        },
        {
          position_group: 'ST',
          label: 'Striker',
          weighted_percentile: 70,
          minutes: 1800,
          status: 'typical',
          outlier: false,
          search: { pos: 'ST' },
        },
      ],
    }),
  ],
};

test.describe('Teams', () => {
  test('league table leads to a team page with the headline, bridge and placeholder tabs', async ({
    page,
  }) => {
    await page.goto('/?minMinutes=0');
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Teams' })
      .click();
    await expect(page).toHaveURL(/\/teams/);
    await expect(page.getByRole('heading', { level: 1, name: 'Teams' })).toBeVisible();
    const rows = page.getByTestId('team-row');
    await expect(rows.first()).toContainText('Synthetic FC Alpha');
    await expect(page.getByTestId('league-finding')).toBeVisible();
    await rows.first().getByRole('link').click();

    await expect(page).toHaveURL(/\/teams\/\d+/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Synthetic FC Alpha');
    await expect(page.getByTestId('headline-figure')).toContainText('pts');
    await expect(page.getByTestId('xi-board').getByRole('link').first()).toBeVisible();
    // The hero's left column carries the season at a glance, with the record and a way to explain xG.
    const glance = page.getByTestId('season-glance');
    await expect(glance.getByRole('heading', { name: 'Season at a glance' })).toBeVisible();
    await expect(glance).toContainText('Top scorer');
    await expect(glance.getByRole('button', { name: 'What is xG?' })).toBeVisible();
    // The window switch sits on the table it controls.
    await page.getByRole('link', { name: 'Last 10' }).click();
    await expect(page).toHaveURL(/window=last_10/);
    // The bridge closes on screen: its last bar is the goal difference.
    await expect(page.getByRole('img', { name: /in total/ })).toBeVisible();

    await page.getByRole('link', { name: 'What-if' }).click();
    const squadLab = page
      .getByTestId('tab-whatif')
      .getByRole('link', { name: 'Open in Squad lab' });
    await expect(squadLab).toHaveAttribute('href', /\/squad-lab\?team=\d+&comp=/);
    await page.getByRole('link', { name: 'Investigate' }).click();
    // Investigate is live now; with no provider key configured it still answers (AI off, said plainly).
    await expect(page.getByTestId('tab-investigate')).toContainText('step by step');
    // The real NDJSON stream through the proxy: with no provider key the first answer line says the AI is off.
    await page.getByRole('button', { name: 'Investigate', exact: true }).click();
    await expect(page.getByTestId('investigate-answer')).toContainText('not available');

    await page.getByRole('link', { name: 'Insights' }).click();
    // Fixture pools are too small for position strength: the card says why rather than staying blank.
    await expect(page.getByTestId('card-weak_positions')).toContainText(
      'No position group is scored',
    );
  });

  test('the insights tab ranks high turnovers beside PPDA', async ({ page }) => {
    await page.goto('/teams');
    const teamHref = await page
      .getByTestId('team-row')
      .first()
      .getByRole('link')
      .getAttribute('href');
    await page.goto(`${teamHref}${teamHref?.includes('?') ? '&' : '?'}tab=insights`);
    const card = page.getByTestId('card-team_pressing');
    await expect(card).toHaveAttribute('data-state', 'ready');
    await expect(card.getByRole('heading', { name: 'Pressing' })).toBeVisible();
    // The fixture leader won the ball high 13 times in 2 matches, once going on to shoot.
    await expect(card.getByText(/6\.5 times a match \(1st of 2\)/)).toBeVisible();
    await expect(card.getByText(/Times a match the team won the ball in open play/)).toBeVisible();
    // The funnel states the season totals (13 won high, 1 ended in a shot) in text as well as bars.
    const zone = card.getByTestId('pressing-zone');
    await expect(zone).toBeVisible();
    await zone.scrollIntoViewIfNeeded();
    // The shaded zone sweeps in once the pitch is on screen; a browser that never reports it visible leaves it at width 0.
    await expect
      .poll(async () => (await zone.locator('span[aria-hidden]').first().boundingBox())?.width ?? 0)
      .toBeGreaterThan(50);
    await expect(
      card
        .getByTestId('pressing-funnel')
        .getByText(/13 high turnovers this season; 1 ended in a shot \(8%\)/),
    ).toBeAttached();
  });

  test('the league table shows high turnovers a match, 6.5 for the fixture leader', async ({
    page,
  }) => {
    await page.goto('/teams');
    const table = page.getByTestId('league-table');
    await expect(table.getByRole('columnheader', { name: /High turnovers/ })).toBeVisible();
    await expect(page.getByTestId('team-row').first()).toContainText('6.5');
  });

  test('a weak position leads to the player search pre-filtered to that position', async ({
    page,
  }) => {
    await page.route('**/api/teams/*/dashboard*', (route) =>
      route.fulfill({ json: SYNTHETIC_DASHBOARD }),
    );
    await page.goto('/teams');
    const teamHref = await page
      .getByTestId('team-row')
      .first()
      .getByRole('link')
      .getAttribute('href');
    // A fresh page load: the Overview tab seeds the dashboard from the server, which a browser mock cannot reach.
    await page.goto(`${teamHref}${teamHref?.includes('?') ? '&' : '?'}tab=insights`);
    await page.getByRole('link', { name: /Search for Centre-back players/ }).click();
    await expect(page).toHaveURL(/pos=CB/);
    await expect(
      page.getByRole('group', { name: 'Position' }).getByRole('button', { name: 'Centre-back' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  test('the what-if tab opens the squad lab with the team already chosen', async ({ page }) => {
    await page.goto('/teams');
    await page.getByTestId('team-row').first().getByRole('link').click();
    await page.getByRole('link', { name: 'What-if' }).click();
    await page.getByRole('link', { name: 'Open in Squad lab' }).click();
    await expect(page).toHaveURL(/\/squad-lab\?team=\d+/);
    await expect(page.getByLabel('Team', { exact: true })).toHaveValue(/\d+/);
    await expect(page.getByTestId('slot-GK1')).toBeVisible();
  });

  test('an unknown team is a 404', async ({ page }) => {
    const response = await page.goto('/teams/999999');
    expect(response?.status()).toBe(404);
  });
});
