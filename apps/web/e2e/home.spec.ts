import { expect, test } from '@playwright/test';

test.describe('Home', () => {
  test('renders page 1 from the server with the attribution footer', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    await expect(page.getByRole('heading', { name: 'Find your next signing' })).toBeVisible();
    await expect(page.getByTestId('player-row').first()).toBeVisible();
    await expect(page.getByRole('img', { name: 'StatsBomb' })).toBeVisible();
  });

  test('opens on the league story with a way into compare, a replay and a question', async ({
    page,
  }) => {
    await page.goto('/?minMinutes=0');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      /beat their chances|read like a scout/,
    );
    const start = page.getByRole('region', { name: 'Start here' });
    await expect(start.getByRole('button', { name: 'Show the answer' })).toBeVisible();
    // The search sits below the board and is unchanged.
    await expect(page.getByRole('searchbox', { name: 'Search players' })).toBeVisible();
  });

  test('search narrows the list and a row click opens the profile route', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    const rows = page.getByTestId('player-row');
    await expect(rows.first()).toBeVisible();
    const firstName = (await rows.first().getByRole('link').first().innerText()).trim();
    const surname = firstName.split(/\s+/).at(-1) ?? firstName;

    await page.getByRole('searchbox', { name: 'Search players' }).fill(surname);
    await expect(page).toHaveURL(new RegExp(`q=${encodeURIComponent(surname)}`));
    await expect(rows.first()).toContainText(surname);

    await rows.first().click();
    await expect(page).toHaveURL(/\/players\/\d+/);
  });

  test('ranks a metric by total or per 90 and keeps the sort row first', async ({ page }) => {
    await page.goto('/?minMinutes=0&sort=assists&view=detailed');
    const rows = page.getByTestId('player-row');
    await expect(rows.first()).toBeVisible();
    await expect(rows.first().getByText('Sorted by')).toHaveCount(1);
    const group = page.getByRole('group', { name: 'Rank by' });
    await expect(group.getByRole('button', { name: 'Total', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await group.getByRole('button', { name: 'Per 90', exact: true }).click();
    await expect(page).toHaveURL(/basis=per90/);
    await expect(rows.first().getByText('Sorted by')).toHaveCount(1);
  });

  test('opens on the compact table, names the sorted metric in the header, and switches views', async ({
    page,
  }) => {
    await page.goto('/?minMinutes=0&sort=assists');
    const rows = page.getByTestId('player-row');
    await expect(rows.first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Compact' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('columnheader', { name: /Assists/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    await expect(rows.first().getByText('Sorted by')).toHaveCount(0);
    // A row is about 44px tall: two short lines, not the stack of metric bars.
    const box = await rows.first().boundingBox();
    expect(box?.height ?? 999).toBeLessThan(60);

    await page.getByRole('button', { name: 'Detailed' }).click();
    await expect(page).toHaveURL(/view=detailed/);
    await expect(rows.first().getByText('Sorted by')).toHaveCount(1);
    await page.getByRole('button', { name: 'Compact' }).click();
    await expect(page).not.toHaveURL(/view=/);
  });

  test('shows the hero, position chips and bulk actions on selected rows', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Find your next signing' }),
    ).toBeVisible();
    await expect(page.getByTestId('home-stats')).toContainText('Players');
    const chips = page.getByRole('group', { name: 'Position' });
    await expect(chips.getByRole('button', { name: 'All positions' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    const rows = page.getByTestId('player-row');
    await expect(rows.nth(1)).toBeVisible();
    await rows.nth(0).getByRole('checkbox').check();
    const bar = page.getByRole('region', { name: '1 selected' });
    await expect(bar.getByRole('button', { name: 'Compare selected' })).toBeDisabled();
    await rows.nth(1).getByRole('checkbox').check();
    await page
      .getByRole('region', { name: '2 selected' })
      .getByRole('link', { name: 'Compare selected' })
      .click();
    await expect(page).toHaveURL(/\/compare\?ids=\d+(,|%2C)\d+/);
    await expect(page.getByTestId('compare-chip')).toHaveCount(2);
  });

  test('bulk add puts the selected players on the shortlist', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    const rows = page.getByTestId('player-row');
    await expect(rows.first()).toBeVisible();
    const name = (await rows.first().getByRole('link').first().innerText()).trim();
    await rows.first().getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Add to shortlist' }).click();
    await page.getByRole('link', { name: 'Shortlist', exact: true }).first().click();
    await expect(page.getByTestId('column-watching').getByText(name)).toBeVisible();
  });

  test('an impossible filter explains itself', async ({ page }) => {
    await page.goto('/?q=zzzzzzzz');
    await expect(page.getByRole('status')).toContainText('match these filters');
  });
});
