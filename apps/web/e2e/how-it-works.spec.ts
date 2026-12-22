import { expect, test } from '@playwright/test';

test.describe('How it works', () => {
  test('shows the eight sections, the calibration chart and the reliability table', async ({
    page,
  }) => {
    await page.goto('/how-it-works');
    await expect(page.getByRole('heading', { level: 1, name: 'How it works' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(8);
    await expect(page.getByTestId('coverage-table')).toBeVisible();
    await expect(page.getByTestId('xg-table')).toBeVisible();
    await expect(page.getByRole('img', { name: /Calibration of/ })).toBeVisible();
    await expect(page.getByTestId('reliability-table')).toBeVisible();
    await expect(page.getByTestId('eval-table')).toBeVisible();
    await expect(page.getByRole('list', { name: /checks/i })).toBeVisible();
  });

  test('reveals a section once it is scrolled to', async ({ page }) => {
    await page.goto('/how-it-works');
    const wrapper = page.locator('[data-reveal]:has(> #decisions)');
    await expect(wrapper).not.toHaveCSS('opacity', '1');
    await wrapper.scrollIntoViewIfNeeded();
    await expect(wrapper).toHaveCSS('opacity', '1');
  });

  test('lists every model card with its intervals, and states the neural benchmark outcome', async ({
    page,
  }) => {
    await page.goto('/how-it-works#models');
    await expect(page.getByRole('heading', { level: 2, name: 'The models' })).toBeVisible();
    await expect(
      page.locator(
        '[data-testid^="model-"][data-testid$="-table"], article[data-testid^="model-"]',
      ),
    ).not.toHaveCount(0);
    const nn = page.getByTestId('model-nn');
    await expect(nn).toContainText('XGBoost ships');
    await expect(nn.getByRole('img', { name: /Learning curve of/ })).toBeVisible();
    await expect(page.getByTestId('model-similarity')).toContainText('Recall@5');
    await expect(
      page.getByTestId('model-xg').getByRole('link', { name: /Model card on GitHub/ }),
    ).toHaveAttribute('href', /model_card\.md$/);
  });

  test('is linked from the top nav, the footer and the command palette', async ({ page }) => {
    // The bar shows the link from 1440px up; narrower desktops reach it from the footer and the palette.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/teams');
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'How it works' })
      .click();
    await expect(page).toHaveURL(/\/how-it-works$/);
    await page.goto('/teams');
    await page.getByRole('contentinfo').getByRole('link', { name: 'How it works' }).click();
    await expect(page).toHaveURL(/\/how-it-works$/);
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: /Search players/ }).fill('how it');
    await page.getByRole('option', { name: /How it works/ }).click();
    await expect(page).toHaveURL(/\/how-it-works$/);
  });

  test('shows an error with a retry when the reliability table cannot load', async ({ page }) => {
    await page.route('**/meta/reliability*', (route) => route.fulfill({ status: 500, body: '{}' }));
    await page.goto('/how-it-works');
    await expect(page.getByText('The reliability table did not load')).toBeVisible();
    await page.unroute('**/meta/reliability*');
    await page.getByRole('button', { name: /try again|retry/i }).click();
    await expect(page.getByTestId('reliability-table')).toBeVisible();
  });
});

test.describe('link previews', () => {
  test('player pages carry their own title and a 1200x630 preview image', async ({
    page,
    request,
  }) => {
    await page.goto('/?minMinutes=0');
    const href = await page
      .getByTestId('player-row')
      .first()
      .getByRole('link')
      .first()
      .getAttribute('href');
    await page.goto(href ?? '/');
    const title = await page.locator('meta[property="og:title"]').getAttribute('content');
    expect(title).toMatch(/· ScoutLens$/);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      'content',
      'summary_large_image',
    );
    const image = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(image).toBeTruthy();
    const res = await request.get(
      new URL(new URL(image ?? '', page.url()).pathname, page.url()).toString(),
    );
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('image/png');
    const png = await res.body();
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  });

  test('team and match pages serve a preview image too', async ({ page, request }) => {
    for (const path of ['/teams', '/matches']) {
      await page.goto(path);
      const href = await page.locator(`a[href^="${path}/"]`).first().getAttribute('href');
      if (!href) continue;
      await page.goto(href);
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
        'content',
        /ScoutLens/,
      );
      const image = await page.locator('meta[property="og:image"]').getAttribute('content');
      const res = await request.get(
        new URL(new URL(image ?? '', page.url()).pathname, page.url()).toString(),
      );
      expect(res.status()).toBe(200);
      const png = await res.body();
      expect(png.readUInt32BE(16)).toBe(1200);
      expect(png.readUInt32BE(20)).toBe(630);
    }
  });
});
