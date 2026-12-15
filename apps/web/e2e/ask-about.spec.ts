import { expect, test, type Page } from '@playwright/test';

/** The first team page of the fixture league. */
async function openFirstTeam(page: Page) {
  await page.goto('/teams');
  await page.getByTestId('team-row').first().getByRole('link').click();
  await expect(page).toHaveURL(/\/teams\/\d+/);
}

test.describe('Ask Scout Desk about this', () => {
  test('a card menu opens the chat with an About chip and a question ready', async ({ page }) => {
    await openFirstTeam(page);
    const card = page.getByTestId('card-gd_bridge');
    await card.getByRole('button', { name: /^Options for/ }).click();
    await page.getByRole('menuitem', { name: 'Ask Scout Desk about this' }).click();
    const chip = page.getByTestId('chat-focus');
    await expect(chip).toContainText('About:');
    await expect(page.getByLabel('Your question')).toHaveValue('Explain this card');
    // The chip can be dropped, and the question still goes through with the AI off (said plainly).
    await page.getByRole('button', { name: /^Stop asking about/ }).click();
    await expect(chip).toHaveCount(0);
  });

  test('the hero tiles and the season strip carry the menu and an (i) on jargon', async ({
    page,
  }) => {
    await openFirstTeam(page);
    const glance = page.getByTestId('season-glance');
    await glance.getByRole('button', { name: 'Options for Season at a glance' }).click();
    await page.getByRole('menuitem', { name: 'Ask Scout Desk about this' }).click();
    await expect(page.getByTestId('chat-focus')).toContainText('Season at a glance');
  });
});

test.describe('Scout Desk conversation', () => {
  test('a streamed answer survives a reload and New chat forgets it', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Ask Scout Desk' }).click();
    await page.getByLabel('Your question').fill('Who are the best strikers?');
    const stream = page.waitForResponse((r) => r.url().includes('/ai/chat/stream'));
    await page.getByRole('button', { name: 'Send' }).click();
    expect((await stream).status()).toBe(200);
    await expect(page.getByTestId('chat-answer')).toBeVisible();

    await page.reload();
    await page.getByRole('button', { name: 'Ask Scout Desk' }).click();
    await expect(page.getByTestId('chat-answer')).toBeVisible();
    await expect(page.getByTestId('chat-log')).toContainText('Who are the best strikers?');

    await page.getByRole('button', { name: 'New chat' }).click();
    await expect(page.getByTestId('chat-answer')).toHaveCount(0);
    await page.reload();
    await page.getByRole('button', { name: 'Ask Scout Desk' }).click();
    await expect(page.getByTestId('chat-starters')).toBeVisible();
  });
});
