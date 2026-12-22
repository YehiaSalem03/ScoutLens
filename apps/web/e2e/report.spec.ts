import { expect, test, type Page } from '@playwright/test';

/** Synthetic fixture players: a striker, a goalkeeper and a centre-back (each with a different map). */
const PLAYERS = { striker: 90110, goalkeeper: 90101, centreBack: 90103 };

/**
 * A part of the report in the page's main content. While a page streams in, React holds a hidden
 * copy of it outside `#content`, and a lookup by test id alone fails if it lands in that moment.
 */
const part = (page: Page, id: string) => page.locator('#content').getByTestId(id);

/** Pages in a PDF buffer: count page objects (`/Type /Page`, not `/Type /Pages`). */
function pdfPages(pdf: Buffer): number {
  return (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
}

async function printedPages(page: Page): Promise<number> {
  await expect(part(page, 'report')).toBeVisible();
  return pdfPages(await page.pdf({ format: 'A4', preferCSSPageSize: true }));
}

test.describe('Player report', () => {
  test('prints on one A4 page in the light theme with the attribution on it', async ({ page }) => {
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
    const footer = part(page, 'report-attribution');
    await expect(footer.getByRole('img', { name: 'StatsBomb' })).toBeVisible();
    await expect(footer).toContainText('Data provided by StatsBomb');
    await expect(footer).toContainText(/Data window/);
    await expect(footer).toContainText(/Generated \d{4}-\d{2}-\d{2}/);
    // One attribution block in print: the app footer is dropped, the report's own stays.
    await expect(page.locator('footer:visible')).toHaveCount(1);
    // App chrome and the report's own buttons are hidden in print.
    await expect(page.getByRole('navigation', { name: 'Primary' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Save as PDF' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Copy link' })).toBeHidden();
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toMatch(
      /rgb\(255, 255, 255\)|rgba\(0, 0, 0, 0\)/,
    );
    expect(
      await page
        .locator('#content')
        .getByTestId('report')
        .evaluate((el) => getComputedStyle(el).getPropertyValue('print-color-adjust')),
    ).toBe('exact');
    expect(await printedPages(page)).toBe(1);
  });

  for (const [role, id] of Object.entries(PLAYERS)) {
    test(`fits the ${role}, a short season, on one page`, async ({ page }) => {
      await page.goto(`/players/${id}/report`);
      await expect(part(page, 'report-point-certainty')).toContainText('Too little to judge');
      expect(await printedPages(page)).toBe(1);
    });
  }

  test('has no sideways scroll on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    for (const id of Object.values(PLAYERS)) {
      await page.goto(`/players/${id}/report`);
      await expect(part(page, 'report')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        375,
      );
    }
  });

  test('saves through the print window, copies the link and describes itself', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => {
      window.print = () => document.body.setAttribute('data-printed', '');
    });
    await page.goto(`/players/${PLAYERS.striker}/report`);
    await expect(async () => {
      await page.getByRole('button', { name: 'Save as PDF' }).click();
      await expect(page.locator('body')).toHaveAttribute('data-printed', '', { timeout: 500 });
    }).toPass();
    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain(`/players/${PLAYERS.striker}/report`);

    await expect(page).toHaveTitle(/ scouting report, /);
    const description = await page
      .locator('meta[property="og:description"]')
      .getAttribute('content');
    const type = await part(page, 'report-point-type').locator('dd').innerText();
    expect(description).toBe(type);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      /opengraph-image/,
    );
  });

  test('an unknown player is a real 404', async ({ page }) => {
    const res = await page.goto('/players/999999/report');
    expect(res?.status()).toBe(404);
  });
});
