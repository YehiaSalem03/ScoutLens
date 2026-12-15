import { expect, test } from '@playwright/test';

/** Pages in a PDF buffer: count page objects (`/Type /Page`, not `/Type /Pages`). */
function pdfPages(pdf: Buffer): number {
  return (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
}

test.describe('Player report', () => {
  test('prints on A4 in the light theme with the attribution on the page', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    await page.getByTestId('player-row').first().getByRole('link').first().click();
    await expect(page).toHaveURL(/\/players\/\d+/);
    const name = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
    await page.getByRole('tab', { name: 'Report' }).click();
    await page.getByRole('link', { name: 'Print report' }).click();
    await expect(page).toHaveURL(/\/players\/\d+\/report/);

    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.locator('html')).toHaveClass(/print/);
    await expect(page.locator('html')).not.toHaveClass(/dark/);

    await page.emulateMedia({ media: 'print' });
    const footer = page.getByTestId('report-attribution');
    await expect(footer.getByRole('img', { name: 'StatsBomb' })).toBeVisible();
    await expect(footer).toContainText('Data provided by StatsBomb');
    await expect(footer).toContainText(/Data window/);
    await expect(footer).toContainText(/Generated \d{4}-\d{2}-\d{2}/);
    // One attribution block in print: the app footer is dropped, the report's own stays.
    await expect(page.locator('footer:visible')).toHaveCount(1);
    // App chrome (sidebar, header) is hidden in print; the report is the only content.
    await expect(page.getByRole('navigation', { name: 'Primary' })).toBeHidden();
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toMatch(
      /rgb\(255, 255, 255\)|rgba\(0, 0, 0, 0\)/,
    );

    const pages = pdfPages(await page.pdf({ format: 'A4', preferCSSPageSize: true }));
    expect(pages).toBeGreaterThanOrEqual(1);
    expect(pages).toBeLessThanOrEqual(3);
  });

  test('an unknown player is a not-found page', async ({ page }) => {
    await page.goto('/players/999999/report');
    // A route with a loading screen streams, so the status is already 200 when the not-found
    // page arrives. The page says so and tells crawlers to skip it.
    await expect(page.getByText(/not found/i).first()).toBeVisible();
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/);
  });
});
