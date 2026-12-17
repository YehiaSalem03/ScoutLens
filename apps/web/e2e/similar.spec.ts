import { expect, test, type Page } from '@playwright/test';

/** Opens the first search result's profile and returns its player id. */
async function firstPlayerId(page: Page): Promise<number> {
  await page.goto('/?minMinutes=0');
  const link = page.getByTestId('player-row').first().getByRole('link').first();
  await expect(link).toBeVisible();
  const href = (await link.getAttribute('href')) ?? '';
  const id = /\/players\/(\d+)/.exec(href)?.[1];
  if (!id) throw new Error(`no player id in ${href}`);
  return Number(id);
}

/** A synthetic similarity response, used where the fixture DB (no profiles) cannot produce rows. */
const SYNTHETIC = (playerId: number) => ({
  player_id: playerId,
  name: 'Synthetic Target',
  comp_season: '2/27',
  position_group: 'ST',
  role_id: 1,
  role_label: 'Target forward',
  available: true,
  reason: null,
  method: 'weighted_cosine',
  dimensions: 12,
  pool_size: 3,
  filters: {
    max_age: 21,
    max_minutes: null,
    limit: 10,
    other_comps_only: { requested: false, available: true, applied: false, reason: null },
  },
  results: [
    {
      player_id: 900001,
      name: 'Synthetic Neighbour',
      comp_season: '2/27',
      competition_name: 'Synthetic League',
      team_id: 1,
      team_name: 'Synthetic FC',
      position_group: 'ST',
      role_id: 1,
      role_label: 'Target forward',
      age_at_start: 20.5,
      minutes: 1200,
      score: 0.93,
      shared_strengths: [
        { metric_id: 'a', label: 'Aerial wins / 90', z_target: 2, z_other: 1.9 },
        { metric_id: 'b', label: 'npxG / 90', z_target: 1.2, z_other: 1.1 },
      ],
      biggest_difference: {
        metric_id: 'c',
        label: 'Dribbles / 90',
        z_target: -0.3,
        z_other: 1.7,
        higher: 'other',
      },
    },
  ],
  caveats: [],
});

test.describe('Similar players', () => {
  test('is reachable from the profile and states why the fixture has no matches', async ({
    page,
  }) => {
    await page.goto('/?minMinutes=0');
    await page.getByTestId('player-row').first().getByRole('link').first().click();
    await page.getByRole('tab', { name: 'Similar' }).click();
    await page.getByRole('link', { name: 'See all similar players' }).click();
    await expect(page).toHaveURL(/\/players\/\d+\/similar/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Players similar to');
    // Fixture players are under the minutes bar for a profile: the list says so instead of staying blank.
    await expect(page.getByRole('status').first()).toContainText('similarity profile');
    await expect(page.getByTestId('role-explorer')).toBeVisible();
  });

  test('the other-competitions filter is disabled with a reason when only one competition is loaded', async ({
    page,
  }) => {
    const id = await firstPlayerId(page);
    await page.goto(`/players/${id}/similar`);
    const box = page.getByRole('checkbox', { name: 'Other competitions only' });
    await expect(box).toBeDisabled();
    await expect(page.getByText(/Only one competition-season is loaded/)).toBeVisible();
  });

  test('a filter goes to the URL, refetches and renders the explained neighbours', async ({
    page,
  }) => {
    const id = await firstPlayerId(page);
    await page.route(/\/api\/players\/\d+\/similar/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(SYNTHETIC(id)),
      }),
    );
    await page.goto(`/players/${id}/similar`);
    await page.getByLabel('Max age').fill('21');
    await expect(page).toHaveURL(/maxAge=21/);
    const row = page.getByTestId('similar-row');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Synthetic Neighbour');
    await expect(row).toContainText('93% similar');
    await expect(row).toContainText('Synthetic Neighbour is much higher on Dribbles / 90');
    await expect(row.getByRole('link', { name: /Compare with/ })).toHaveAttribute(
      'href',
      new RegExp(`/compare\\?ids=${id},900001`),
    );
    // The row is a link to that player, so the list is a way forward.
    await expect(
      row.getByRole('link', { name: 'Synthetic Neighbour', exact: true }),
    ).toHaveAttribute('href', /\/players\/900001/);
    // The mocked answer says the filter is available, so the box is enabled.
    await expect(page.getByRole('checkbox', { name: 'Other competitions only' })).toBeEnabled();
  });
});
