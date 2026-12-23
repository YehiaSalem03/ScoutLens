import { expect, test, type Page } from '@playwright/test';

/** The path of the preview both kinds of card name; the tags carry the site's public address. */
async function previewPath(page: Page): Promise<string> {
  const og = await page.locator('meta[property="og:image"]').getAttribute('content');
  await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', og ?? '');
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
    'content',
    'summary_large_image',
  );
  const url = new URL(og ?? '', page.url());
  return url.pathname + url.search;
}

test('Home names one drawn 1200x630 preview for every card', async ({ page, request }) => {
  await page.goto('/');
  const path = await previewPath(page);
  expect(path).toMatch(/^\/opengraph-image/);
  const res = await request.get(path);
  expect(res.headers()['content-type']).toContain('image/png');
  const png = await res.body();
  expect(png.readUInt32BE(16)).toBe(1200);
  expect(png.readUInt32BE(20)).toBe(630);
  // The fixture has a league story but no 900-minute player: the headline over an empty pitch,
  // not the site-wide picture a failed render would serve.
  expect(png.equals(await (await request.get('/og.png')).body())).toBe(false);
});

test('a page with no preview of its own names og.png for every card', async ({ page }) => {
  await page.goto('/teams');
  expect(await previewPath(page)).toBe('/og.png');
});
