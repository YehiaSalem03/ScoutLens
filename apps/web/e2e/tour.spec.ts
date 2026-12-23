import { expect, test, type Page } from '@playwright/test';
import { tourStrings as S } from '../lib/strings-tour';
import { hydrated } from './hydration';

/**
 * The 60-second tour. The fixture has no player with 900 minutes, so Home has no live pitch and no
 * spotlight: with `minMinutes=0` the stops are the headline, a player from the search rows, a
 * comparison of those rows and the case study.
 */
const LINK = '/?tour=1&minMinutes=0';
const START = 'Take the 60-second tour';
const TITLES = [
  S.stops.headline.title,
  S.stops.playerUnranked.title,
  S.stops.compare.title(3),
  S.stops.case.title,
] as const;
const PATHS = [
  /^\/$/,
  /^\/players\/\d+$/,
  /^\/compare$/,
  /^\/case-studies\/would-scoutlens-have-found-them$/,
] as const;

const card = (page: Page) => page.locator('[data-variant="corner"]');
const heading = (page: Page) => page.locator('#content h1:visible');
const button = (page: Page, name: string) => card(page).getByRole('button', { name, exact: true });
const next = (page: Page) => button(page, S.next);
const back = (page: Page) => button(page, S.back);
const path = (page: Page) => new URL(page.url()).pathname;
const startButton = (page: Page) => page.locator('#content').getByRole('button', { name: START });
const outlined = (page: Page) => page.locator('[data-tour-here]');

/** The card says this stop's words, on its page, with its element outlined. */
async function atStop(page: Page, n: 1 | 2 | 3 | 4) {
  await expect(card(page)).toHaveAccessibleName(TITLES[n - 1]!, { timeout: 15_000 });
  await expect(card(page)).toContainText(S.progress(n, 4));
  expect(path(page)).toMatch(PATHS[n - 1]!);
  // The case study keeps its page at the top instead of outlining anything.
  await expect(outlined(page)).toHaveCount(n === 4 ? 0 : 1);
}

async function openTour(page: Page) {
  await page.goto(LINK);
  await atStop(page, 1);
}

/** Loaded and hydrated, so a key press or a click is not lost. */
async function ready(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  await hydrated(page.getByRole('button', { name: 'Ask Scout Desk' }));
}

async function pickFromPalette(page: Page) {
  await page.keyboard.press('Control+k');
  const box = page.getByRole('combobox', { name: /Search players/ });
  await expect(box).toBeFocused();
  await box.fill('tour');
  await expect(page.getByRole('option', { name: START })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
}

/** A tour saved by hand, carried on by a reload: the way to a page the fixture would never offer. */
async function seedTour(page: Page, hrefs: { player: string; compare: string }) {
  await ready(page, '/?minMinutes=0');
  await page.evaluate(
    ({ player, compare }) => {
      sessionStorage.setItem(
        'scoutlens-tour',
        JSON.stringify({
          index: 0,
          stops: [
            { id: 'headline', href: '/', names: ['Northbridge'] },
            { id: 'player', href: player, names: ['Player'], fromRanking: false },
            { id: 'compare', href: compare, names: ['A', 'B', 'C'] },
          ],
        }),
      );
    },
    { player: hrefs.player, compare: hrefs.compare },
  );
  await page.reload();
  await expect(card(page)).toHaveAccessibleName(S.stops.headline.title);
}

/** The comparison Home's own tour would open. */
async function compareHrefFromTour(page: Page): Promise<string> {
  await openTour(page);
  const href = await page.evaluate(
    () =>
      (
        JSON.parse(sessionStorage.getItem('scoutlens-tour')!) as { stops: { href: string }[] }
      ).stops.at(2)!.href,
  );
  await button(page, S.close).click();
  await expect(card(page)).toHaveCount(0);
  return href;
}

test.describe('starting and not starting', () => {
  test('the button on Home starts it, with focus on Next', async ({ page }) => {
    await ready(page, '/?minMinutes=0');
    await expect(card(page)).toHaveCount(0);
    await (await hydrated(startButton(page))).click();
    await atStop(page, 1);
    await expect(next(page)).toBeFocused();
    await expect(back(page)).toHaveCount(0);
  });

  test('the palette starts it on Home', async ({ page }) => {
    await ready(page, '/?minMinutes=0');
    await pickFromPalette(page);
    await atStop(page, 1);
    await expect(next(page)).toBeFocused();
  });

  test('the palette starts it from another page, by way of Home', async ({ page }) => {
    await ready(page, '/teams');
    await pickFromPalette(page);
    await expect(card(page)).toHaveAccessibleName(S.stops.headline.title);
    await expect(next(page)).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
  });

  test('the link waits for the splash, then drops only `tour` from the address', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      new MutationObserver(() => {
        if (
          document.documentElement.classList.contains('splash-running') &&
          document.querySelector('[data-variant="corner"]')
        )
          document.documentElement.dataset.tooSoon = '';
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto(`${LINK}&splash=1`);
    await expect(page.locator('[data-splash]')).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    await atStop(page, 1);
    await expect(page.locator('[data-splash]')).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-too-soon', '');
    const url = new URL(page.url());
    expect(url.searchParams.has('tour')).toBe(false);
    expect(url.searchParams.get('minMinutes')).toBe('0');
  });

  test('a plain visit, a reload after closing and Back after closing never open it', async ({
    page,
  }) => {
    await ready(page, '/?minMinutes=0');
    await expect(startButton(page)).toBeVisible();
    await expect(card(page)).toHaveCount(0);

    await openTour(page);
    await next(page).click();
    await atStop(page, 2);
    await button(page, S.close).click();
    await expect(card(page)).toHaveCount(0);

    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(card(page)).toHaveCount(0);

    await page.goBack();
    await expect(startButton(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(card(page)).toHaveCount(0);
  });
});

test.describe('the whole tour', () => {
  test('by mouse, with focus on the case study title at the end', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // Not a refused request: the profile's AI text is rate limited, and the page copes with that.
    page.on('console', (m) => {
      if (m.type() === 'error' && !m.text().includes('status of 429')) errors.push(m.text());
    });

    await openTour(page);
    await next(page).click();
    await atStop(page, 2);
    await expect(next(page)).toBeFocused();
    await next(page).click();
    await atStop(page, 3);
    await back(page).click();
    await atStop(page, 2);
    await expect(back(page)).toBeFocused();
    await back(page).click();
    await atStop(page, 1);
    // Back is gone on the first stop, so focus moves to Next rather than being lost.
    await expect(next(page)).toBeFocused();

    for (const n of [2, 3, 4] as const) {
      await next(page).click();
      await atStop(page, n);
    }
    await expect(next(page)).toHaveCount(0);
    await button(page, S.finish).click();
    await expect(card(page)).toHaveCount(0);
    await expect(heading(page)).toBeFocused();
    await expect(outlined(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('by keyboard only', async ({ page }) => {
    await ready(page, '/?minMinutes=0');
    await pickFromPalette(page);
    await atStop(page, 1);
    await expect(next(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await atStop(page, 2);
    await page.keyboard.press('ArrowRight');
    await atStop(page, 3);
    await page.keyboard.press('ArrowLeft');
    await atStop(page, 2);
    await page.keyboard.press('Enter');
    await atStop(page, 3);
    await page.keyboard.press('Enter');
    await atStop(page, 4);
    await expect(button(page, S.finish)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(card(page)).toHaveCount(0);
    await expect(heading(page)).toBeFocused();
  });

  test('Escape closes, but only the palette when that is on top', async ({ page }) => {
    await openTour(page);
    await page.keyboard.press('Control+k');
    const box = page.getByRole('combobox', { name: /Search players/ });
    await expect(box).toBeFocused();
    // A press in the instant the palette is still arriving does nothing, so press until it goes.
    await expect(async () => {
      await page.keyboard.press('Escape');
      await expect(box).toHaveCount(0, { timeout: 500 });
    }).toPass();
    await expect(card(page)).toHaveAccessibleName(TITLES[0]);
    await expect(next(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(card(page)).toHaveCount(0);
    await expect(heading(page)).toBeFocused();
  });

  test('Back moves it back, another link ends it', async ({ page }) => {
    await openTour(page);
    await next(page).click();
    await atStop(page, 2);
    await next(page).click();
    await atStop(page, 3);
    await page.goBack();
    await atStop(page, 2);
    await page.goBack();
    await atStop(page, 1);
    await page.goForward();
    await atStop(page, 2);
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Teams' })
      .click();
    await expect(page).toHaveURL(/\/teams/);
    await expect(card(page)).toHaveCount(0);
  });

  test('a reload mid-tour carries on at the same stop', async ({ page }) => {
    await openTour(page);
    await next(page).click();
    await atStop(page, 2);
    await next(page).click();
    await atStop(page, 3);
    await page.reload();
    await atStop(page, 3);
    await next(page).click();
    await atStop(page, 4);
  });

  test('works with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openTour(page);
    for (const n of [2, 3, 4] as const) {
      await next(page).click();
      await atStop(page, n);
    }
    await button(page, S.finish).click();
    await expect(heading(page)).toBeFocused();
  });

  test('names and describes the card, and reads out each new stop once', async ({ page }) => {
    await openTour(page);
    await expect(card(page)).toHaveRole('dialog');
    await expect(card(page)).toHaveAccessibleDescription(/won more points than their chances/);
    const status = card(page).getByRole('status');
    await expect(status).toBeEmpty();
    await status.evaluate((el) => {
      const said: string[] = [];
      Object.assign(window, { said });
      new MutationObserver(() => said.push(el.textContent ?? '')).observe(el, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    });

    await next(page).click();
    await atStop(page, 2);
    const words = `${S.progress(2, 4)}. ${TITLES[1]}. ${S.stops.playerUnranked.body}`;
    await expect(status).toHaveText(words);
    await expect(card(page)).toHaveAccessibleDescription(S.stops.playerUnranked.body);
    // Long enough for a second announcement to have shown up.
    await page.waitForTimeout(500);
    const said = await page.evaluate(() => (window as unknown as { said: string[] }).said);
    expect(said.filter((s) => s.includes(TITLES[1]))).toEqual([words]);
  });
});

test.describe('pages that are slow or missing', () => {
  const profileData = (url: URL) =>
    url.pathname.startsWith('/players/') && url.searchParams.has('_rsc');

  test('a slow page shows the opening words, then the stop', async ({ page }) => {
    await page.route(profileData, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await openTour(page);
    await next(page).click();
    await expect(card(page)).toHaveAccessibleName(S.opening.player);
    await expect(next(page)).toBeFocused();
    await atStop(page, 2);
  });

  test('a page that never answers says so, and Next still reaches the comparison', async ({
    page,
  }) => {
    await page.route(profileData, () => new Promise<void>(() => {}));
    await openTour(page);
    await next(page).click();
    await expect(card(page)).toHaveAccessibleName(S.opening.player);
    await expect(card(page)).toContainText(S.stalled, { timeout: 12_000 });
    await next(page).click();
    await atStop(page, 3);
  });

  test('a player that is not there says so, and Next still reaches the comparison', async ({
    page,
  }) => {
    const compare = await compareHrefFromTour(page);
    await seedTour(page, { player: '/players/999999', compare });
    await next(page).click();
    await expect(page).toHaveURL(/\/players\/999999/);
    await expect(card(page)).toContainText(S.stalled, { timeout: 12_000 });
    await next(page).click();
    await expect(card(page)).toHaveAccessibleName(S.stops.compare.title(3), { timeout: 15_000 });
    await expect(outlined(page)).toHaveCount(1);
  });
});

test.describe('on a phone (375 px, touch)', () => {
  test.use({ viewport: { width: 375, height: 740 }, hasTouch: true });

  /** No sideways scroll, the card on screen, and the footer's credit reachable above it. */
  async function fits(page: Page) {
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
    // The card grows in as it slides: measure it only once that is over.
    await card(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    await expect
      .poll(async () => {
        const box = (await card(page).boundingBox())!;
        return box.x >= 0 && box.y >= 0 && box.x + box.width <= 375 && box.y + box.height <= 740;
      })
      .toBe(true);
    for (const control of await card(page).getByRole('button').all())
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const credit = page.getByRole('contentinfo').getByRole('link').first();
    await expect
      .poll(async () => {
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        const a = (await credit.boundingBox())!;
        const b = (await card(page).boundingBox())!;
        return b.y - (a.y + a.height);
      })
      .toBeGreaterThanOrEqual(0);
  }

  test('the whole tour by touch fits the screen at every stop', async ({ page }) => {
    await ready(page, '/?minMinutes=0');
    await (await hydrated(startButton(page))).tap();
    for (const n of [1, 2, 3, 4] as const) {
      await atStop(page, n);
      await fits(page);
      if (n < 4) await next(page).tap();
    }
    await button(page, S.finish).tap();
    await expect(card(page)).toHaveCount(0);
    await expect(heading(page)).toBeFocused();
  });
});
