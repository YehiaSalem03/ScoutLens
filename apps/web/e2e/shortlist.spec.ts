import { expect, test, type Page } from '@playwright/test';

/** Opens the first search result's profile and adds that player to the shortlist (fixture data). */
async function addFirstPlayer(page: Page): Promise<string> {
  await page.goto('/?minMinutes=0');
  const rows = page.getByTestId('player-row');
  await expect(rows.first()).toBeVisible();
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/players\/\d+/);
  const name = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
  await page
    .getByRole('button', { name: /^Add to shortlist/ })
    .first()
    .click();
  await expect(page.getByRole('link', { name: 'On your shortlist' }).first()).toBeVisible();
  return name;
}

test.describe('Shortlist', () => {
  test('a player added from the profile appears on the board and survives a reload', async ({
    page,
  }) => {
    const name = await addFirstPlayer(page);
    await page.getByRole('link', { name: 'Shortlist' }).first().click();
    await expect(page).toHaveURL(/\/shortlist/);
    const watching = page.getByTestId('column-watching');
    await expect(watching.getByText(name)).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('column-watching').getByText(name)).toBeVisible();
  });

  test('adding a player flies a magnet to the shortlist link, then removes it', async ({
    page,
  }) => {
    await page.goto('/?minMinutes=0');
    await page.getByTestId('player-row').first().getByRole('link').first().click();
    await expect(page).toHaveURL(/\/players\/\d+/);
    // The magnet lives for half a second, so note it as it is added rather than poll for it.
    await page.evaluate(() => {
      new MutationObserver((records) => {
        for (const node of records.flatMap((r) => [...r.addedNodes]))
          if (node instanceof HTMLElement && node.dataset.testid === 'shortlist-flight')
            document.body.dataset.flew = 'yes';
      }).observe(document.body, { childList: true });
    });
    await page
      .getByRole('button', { name: /^Add to shortlist/ })
      .first()
      .click();
    await expect(page.locator('body')).toHaveAttribute('data-flew', 'yes');
    await expect(page.getByTestId('shortlist-flight')).toHaveCount(0);
  });

  test('moves a card to the next stage with the keyboard alone', async ({ page }) => {
    const name = await addFirstPlayer(page);
    await page.goto('/shortlist');
    const handle = page.getByTestId('column-watching').getByTestId('drag-handle').first();
    await handle.focus();
    // Each step waits for dnd-kit's spoken announcement, which is also what a screen reader hears.
    await page.keyboard.press('Space');
    await expect(page.getByRole('status').filter({ hasText: /is over Watching/ })).toHaveCount(1);
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('status').filter({ hasText: /is over Analysing/ })).toHaveCount(1);
    await page.keyboard.press('Space');
    await expect(page.getByTestId('column-analysing').getByText(name)).toBeVisible();
    await expect(page.getByTestId('column-watching').getByText(name)).toHaveCount(0);
  });

  test('says so on load when browser storage is blocked', async ({ page }) => {
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('blocked', 'SecurityError');
      };
    });
    await page.goto('/shortlist');
    await expect(page.getByTestId('storage-banner')).toContainText('kept in memory only');
    await expect(page.getByText('Your shortlist is empty.')).toBeVisible();
  });

  test('shows the banner as soon as a change cannot be saved', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    await page.getByTestId('player-row').first().getByRole('link').first().click();
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('blocked', 'SecurityError');
      };
    });
    await page
      .getByRole('button', { name: /^Add to shortlist/ })
      .first()
      .click();
    // The in-page link is a client-side navigation, so the in-memory entry survives it.
    await page.getByRole('link', { name: 'On your shortlist' }).first().click();
    await expect(page.getByTestId('storage-banner')).toContainText('kept in memory only');
    await expect(page.getByTestId('shortlist-card')).toHaveCount(1);
  });

  test('removes a card with a quiet icon and brings it back with Undo', async ({ page }) => {
    const name = await addFirstPlayer(page);
    await page.goto('/shortlist');
    await expect(page.getByTestId('column-watching').getByText(name)).toBeVisible();
    await page.getByRole('button', { name: `Remove ${name} from the shortlist` }).click();
    await expect(page.getByTestId('shortlist-card')).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('column-watching').getByText(name)).toBeVisible();
  });

  test('opens the inline editor and moves the stage from it', async ({ page }) => {
    const name = await addFirstPlayer(page);
    await page.goto('/shortlist');
    await page.getByRole('button', { name: `Edit ${name}` }).click();
    // The card slides to its new lane: its list item is moved by a transform on the way.
    await page.evaluate(() => {
      new MutationObserver((records) => {
        for (const { target } of records)
          if (target instanceof HTMLLIElement && target.style.transform.includes('translate'))
            document.body.dataset.slid = 'yes';
      }).observe(document.body, { subtree: true, attributeFilter: ['style'] });
    });
    await page.getByLabel('Stage').selectOption('analysing');
    await expect(page.getByTestId('column-analysing').getByText(name)).toBeVisible();
    await expect(page.locator('body')).toHaveAttribute('data-slid', 'yes');
  });
  test('rates a player and shows the note and tags on the card', async ({ page }) => {
    const name = await addFirstPlayer(page);
    await page.goto('/shortlist');
    const card = page.getByTestId('shortlist-card').first();
    await card.getByRole('radio', { name: '4 of 5' }).click();
    await expect(card.getByRole('radiogroup', { name: 'Rating, 4 of 5' })).toBeVisible();
    await card.getByRole('button', { name: `Edit ${name}` }).click();
    await card.getByLabel('Notes').fill('Sharp first touch\nGood in the box');
    await card.getByLabel('Tags').first().press('Tab');
    await card.getByLabel('Tags').fill('loan');
    await card.getByLabel('Tags').press('Enter');
    await card.getByRole('button', { name: `Edit ${name}` }).click();
    await expect(card.getByTestId('card-note')).toContainText('Sharp first touch');
    await expect(card.getByRole('list', { name: 'Tags' })).toContainText('loan');
    await page.reload();
    await expect(
      page
        .getByTestId('shortlist-card')
        .first()
        .getByRole('radiogroup', { name: 'Rating, 4 of 5' }),
    ).toBeVisible();
  });

  test('builds a shadow team slot and keeps it after a reload', async ({ page }) => {
    const name = await addFirstPlayer(page);
    await page.goto('/shortlist');
    await page.getByRole('tab', { name: 'Shadow team' }).click();
    await expect(page).toHaveURL(/view=shadow/);
    await page.getByLabel('Formation').selectOption('4-3-3');
    await page.getByLabel(`Assign ${name} to slot`).selectOption('ST1');
    await expect(page.getByTestId('shadow-slot-ST1')).toContainText(name);
    await expect(page.getByRole('link', { name: `Try ${name} in Squad lab` })).toHaveAttribute(
      'href',
      /\/squad-lab\?a=ST1\./,
    );
    await page.reload();
    await expect(page.getByLabel('Formation')).toHaveValue('4-3-3');
    await expect(page.getByTestId('shadow-slot-ST1')).toContainText(name);
    const exported = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('scoutlens.shortlist.v1') ?? '{}'),
    );
    expect(exported.version).toBe(2);
    expect(exported.shadow.slots.ST1).toHaveLength(1);
  });
});
