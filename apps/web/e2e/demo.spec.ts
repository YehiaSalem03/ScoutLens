import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { DemoScript, DemoStop } from '../components/demo/types';
import { strings } from '../lib/strings';
import { demoStrings as S } from '../lib/strings-demo';
import { hydrated } from './hydration';

/**
 * The demo. The fixture has none of its cast, so the script route offers nothing there: the browser
 * is answered with a made-up script over the fixture's own players and match.
 */
const API = 'http://localhost:3101';
const MATCH = 9000001;
/**
 * No fixture player has similar players to compare with, so the profile's own Compare link stands
 * in for the button the real script presses there.
 */
const COMPARE = 'profile-compare';
/** Any player but the one the shared result is checked with. */
const PICKED = 1;

const card = (page: Page) => page.locator('[data-variant="corner"]');
const question = (page: Page) => page.getByRole('dialog', { name: S.question.title });
const button = (page: Page, name: string) => card(page).getByRole('button', { name, exact: true });
const lit = (page: Page) => page.locator('[data-demo-here]');
const path = (page: Page) => new URL(page.url()).pathname;
const startButton = (page: Page) =>
  page.locator('#content').getByRole('button', { name: strings.demo.start });

async function read<T>(request: APIRequestContext, url: string): Promise<T> {
  const response = await request.get(`${API}${url}`);
  expect(response.ok()).toBe(true);
  return (await response.json()) as T;
}

/** Two fixture players and a match with a moment. */
async function madeUpScript(request: APIRequestContext): Promise<DemoScript> {
  const { items } = await read<{ items: { player_id: number; comp_season: string }[] }>(
    request,
    '/players/search?minMinutes=0',
  );
  const { player_id: id, comp_season: comp } = items[0]!;
  const other = items.find((row) => row.player_id !== id)!.player_id;
  const { moments } = await read<{ moments: { id: number }[] }>(
    request,
    `/matches/${MATCH}/moments`,
  );
  const q = `?comp=${encodeURIComponent(comp)}`;
  const facts = {
    name: 'Holder',
    pick: 'Newman',
    similarity: 70,
    interceptions: 91,
    recoveries: 82,
    pool: '30 midfielders',
    winner: 'Winner',
    loser: 'Loser',
    scorer: 'Scorer',
    seconds: 9,
    xg: 7,
  };
  const before: DemoStop[] = [
    {
      id: 'target',
      href: `/players/${id}${q}`,
      target: 'player',
      act: 'read',
      seconds: 25,
      facts,
    },
    {
      id: 'move',
      href: `/matches/${MATCH}/replay?moment=${moments[0]!.id}`,
      target: 'moment',
      act: 'guess',
      press: 'play-move',
      seconds: 50,
      facts,
    },
    {
      id: 'pick',
      // Over the page before it, as the real script has it.
      href: `/matches/${MATCH}/replay?moment=${moments[0]!.id}`,
      target: 'blind-pick',
      act: 'pick',
      seconds: 40,
      facts,
    },
  ];
  const after: DemoStop[] = [
    {
      id: 'compare',
      href: `/players/${id}${q}`,
      target: 'player',
      act: 'press',
      press: COMPARE,
      lands: '/compare',
      seconds: 30,
      facts,
    },
    {
      id: 'desk',
      href: `/players/${other}${q}`,
      target: 'ask',
      act: 'press',
      press: 'ask-weakest',
      open: 'overview-tab',
      seconds: 35,
      facts,
    },
    {
      id: 'report',
      href: `/players/${other}${q}`,
      target: 'report',
      act: 'press',
      press: 'report',
      open: 'report-tab',
      lands: `/players/${other}/report`,
      seconds: 25,
      facts,
    },
    {
      id: 'finish',
      href: `/players/${other}${q}`,
      target: 'player',
      act: 'finish',
      seconds: 35,
      facts,
    },
  ];
  const candidates = (['A', 'B', 'C'] as const).map((key, i) => ({
    key,
    playerId: [PICKED, 2, 3][i]!,
    name: `Newcomer ${key}`,
    team: `Town ${key}`,
    figures: [{ label: 'Rating', value: `7${i}` }],
    verdict: { likes: 'Wins the ball.', warns: 'Rarely shoots.', sure: 'Good.' },
    stops: after,
  }));
  return { route: 'scout', stops: [...before, ...after], candidates };
}

let script: DemoScript;

async function serve(page: Page, scripts: readonly DemoScript[]) {
  await page.route('**/demo/script*', (route) => {
    const asked = new URL(route.request().url()).searchParams.get('route');
    return route.fulfill({ json: scripts.find((s) => s.route === asked) ?? null });
  });
}

test.beforeEach(async ({ page, request }) => {
  script = await madeUpScript(request);
  await page.addInitScript((value) => {
    new MutationObserver(() => {
      document
        .querySelector('[data-demo="player"] a[href^="/compare"]')
        ?.setAttribute('data-demo', value);
    }).observe(document, { childList: true, subtree: true });
  }, COMPARE);
  await serve(page, [script]);
});

const words = (n: number) => S.stop(script.stops[n - 1]!);

/** The card says this stop's words, on its page. */
async function atStop(page: Page, n: number) {
  await expect(card(page)).toHaveAccessibleName(words(n).title, { timeout: 15_000 });
  await expect(card(page)).toContainText(S.progress(n, script.stops.length));
}

/** Loaded and hydrated, so a key press or a click is not lost. */
async function ready(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  await hydrated(page.getByRole('button', { name: 'Ask Scout Desk' }));
}

async function open(page: Page) {
  await page.goto('/?demo=scout');
  await atStop(page, 1);
}

/** Asks the card to press the stop's button, once the page is able to answer it. */
async function doIt(page: Page, target: string) {
  await hydrated(page.locator(`#content [data-demo="${target}"]:visible`).first());
  await button(page, S.doIt).click();
}

/** Plays the move, then locks in a guess: the page keeps the xG to itself until then. */
async function guess(page: Page) {
  const xg = page.locator('#content [data-demo-xg]').first();
  await expect(xg).toBeHidden();
  await doIt(page, 'play-move');
  const slider = card(page).getByRole('slider');
  await expect(slider).toBeVisible({ timeout: 20_000 });
  await expect(xg).toBeHidden();
  await slider.fill('30');
  await button(page, S.guess.lock).click();
  await expect(card(page).getByTestId('guess-result')).toBeVisible();
  await expect(xg).toBeVisible();
}

/** Takes player A: nobody is named before that. */
async function pick(page: Page) {
  await expect(card(page)).not.toContainText('Newcomer');
  await button(page, S.pick.choose('A')).click();
  await expect(card(page)).toContainText('Town C');
  await button(page, S.next).click();
}

async function walk(page: Page) {
  await open(page);
  await expect(lit(page)).toHaveAttribute('data-demo', 'player');
  await button(page, S.next).click();

  await atStop(page, 2);
  await expect(page.locator('.demo-label')).toHaveText(S.press);
  await guess(page);
  await button(page, S.next).click();

  await atStop(page, 3);
  await pick(page);

  await atStop(page, 4);
  await doIt(page, COMPARE);
  await expect.poll(() => path(page)).toBe('/compare');
  // Nothing is left to point at, so nothing is dimmed.
  await expect(page.locator('.demo-dim')).toHaveCount(0);
  await expect(card(page)).toContainText(words(4).explore!);
  await button(page, S.next).click();

  await atStop(page, 5);
  await doIt(page, 'ask-weakest');
  await expect(page.locator('#content [data-demo="ask"][data-demo-done]')).toBeVisible({
    timeout: 20_000,
  });
  await button(page, S.next).click();

  await atStop(page, 6);
  await expect(lit(page)).toHaveAttribute('data-demo', 'report-tab');
  await doIt(page, 'report-tab');
  await expect.poll(() => path(page), { timeout: 15_000 }).toMatch(/\/report$/);
  await button(page, S.next).click();

  await atStop(page, 7);
  await expect(card(page)).toContainText('You signed Newman.');
  await expect(card(page)).toContainText(S.full.notOurs);
  await expect(card(page).getByRole('link', { name: S.full.save })).toBeVisible();
  await expect(card(page).getByRole('link', { name: S.full.whatsapp })).toHaveAttribute(
    'target',
    '_blank',
  );
  await button(page, S.full.whatIf('B')).click();
  await expect(card(page)).toContainText('If you had signed Newcomer B.');
  await button(page, S.full.explore).click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.locator('.demo-dim')).toHaveCount(0);
}

test.describe('the opening question', () => {
  test('is not put to an automated browser', async ({ page }) => {
    await ready(page, '/?minMinutes=0');
    await ready(page, '/');
    await expect(startButton(page)).toBeVisible();
    await expect(question(page)).toHaveCount(0);
  });

  test('is put to a visitor on every load of the home page, and not on the way back', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    });
    await page.goto('/?nosplash');
    // The live pitch plays its season first.
    await expect(question(page)).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: S.question.dismiss }).click();
    await expect(question(page)).toHaveCount(0);
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Teams' })
      .click();
    await expect(page).toHaveURL(/\/teams/);
    await page.goBack();
    await expect(startButton(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(question(page)).toHaveCount(0);
    await page.reload();
    await expect(question(page)).toBeVisible({ timeout: 15_000 });
  });

  test('waits for the splash, keeps focus inside and closes on Escape or a click outside', async ({
    page,
  }) => {
    await page.goto('/?ask=1&splash=1&minMinutes=0');
    await expect(page.locator('[data-splash]')).toBeVisible();
    await expect(question(page)).toHaveCount(0);
    await expect(question(page)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-splash]')).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has('ask')).toBe(false);
    const scout = question(page).getByRole('button', { name: /^Scout/ });
    await expect(scout).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(scout).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(question(page)).toHaveCount(0);

    await (await hydrated(startButton(page))).click();
    await expect(question(page)).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(question(page)).toHaveCount(0);
  });

  test('opens from the palette on another page and starts the chosen route', async ({ page }) => {
    await ready(page, '/teams');
    await page.keyboard.press('Control+k');
    const box = page.getByRole('combobox', { name: /Search players/ });
    await expect(box).toBeFocused();
    await box.fill('demo');
    await expect(page.getByRole('option', { name: strings.demo.start })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('Enter');
    await expect(question(page)).toBeVisible();
    await page.keyboard.press('Enter');
    await atStop(page, 1);
    await expect(button(page, S.next)).toBeFocused();
  });

  test('says why the button did nothing when no route can be built', async ({ page }) => {
    await page.unroute('**/demo/script*');
    // The fixture has none of the cast, so the real route answers that there is no demo.
    await ready(page, '/?minMinutes=0');
    await (await hydrated(startButton(page))).click();
    await expect(page.getByText(strings.demo.cannotStart)).toBeVisible();
    await expect(question(page)).toHaveCount(0);
  });
});

test.describe('the stops', () => {
  test('walk from the profile to the report, pressing the real buttons', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await walk(page);
    expect(errors).toEqual([]);
  });

  test('walk the same way with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await walk(page);
  });

  test('take the visitor’s own press, and Back returns to a stop already done', async ({
    page,
  }) => {
    await open(page);
    await button(page, S.next).click();
    await atStop(page, 2);
    await button(page, S.next).or(button(page, S.doIt)).focus();
    await page.keyboard.press('ArrowRight');
    await atStop(page, 3);
    await pick(page);
    await atStop(page, 4);
    await (await hydrated(page.locator(`[data-demo="${COMPARE}"]`))).click();
    await expect.poll(() => path(page)).toBe('/compare');
    await expect(button(page, S.next)).toBeVisible();
    await page.goBack();
    await atStop(page, 4);
    await expect(button(page, S.next)).toBeVisible();
    await page.reload();
    await atStop(page, 4);
  });

  test('press the button by themselves after a wait', async ({ page }) => {
    await page.clock.install();
    await open(page);
    await button(page, S.next).click();
    await atStop(page, 2);
    await hydrated(page.locator('[data-demo="play-move"]'));
    // The card's own scroll restarts the wait, so time is run on until the press shows.
    await expect(async () => {
      await page.clock.runFor(15_000);
      await expect(page.getByTestId('moment-position')).toContainText('Step', { timeout: 500 });
    }).toPass();
  });

  test('Escape closes, and another link ends the demo', async ({ page }) => {
    await open(page);
    await page.keyboard.press('Escape');
    await expect(card(page)).toHaveCount(0);

    await open(page);
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Teams' })
      .click();
    await expect(page).toHaveURL(/\/teams/);
    await expect(card(page)).toHaveCount(0);
  });

  test('a page that never answers says so, and the next stop is still reached', async ({
    page,
  }) => {
    await page.route(
      (url) => url.pathname.startsWith('/matches/') && url.searchParams.has('_rsc'),
      () => new Promise<void>(() => {}),
    );
    await open(page);
    await button(page, S.next).click();
    await expect(card(page)).toHaveAccessibleName(words(2).opening);
    await expect(card(page)).toContainText(S.stalled, { timeout: 12_000 });
    await button(page, S.skipStalled).click();
    await atStop(page, 3);
  });
});

test.describe('looking around', () => {
  const pill = (page: Page) => page.getByRole('region', { name: S.pill.name });

  test('folds the demo to a pill that survives other pages and a reload', async ({ page }) => {
    await open(page);
    const start = path(page);
    await button(page, S.lookAround).click();
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator('.demo-dim')).toHaveCount(0);
    await expect(pill(page)).toContainText(S.progress(1, script.stops.length));

    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Teams' })
      .click();
    await expect(page).toHaveURL(/\/teams/);
    await expect(pill(page)).toBeVisible();
    await page.reload();
    await expect(pill(page)).toBeVisible();

    await (await hydrated(pill(page).getByRole('button', { name: S.pill.back }))).click();
    await atStop(page, 1);
    expect(path(page)).toBe(start);
    await button(page, S.lookAround).click();
    await pill(page).getByRole('button', { name: S.close }).click();
    await expect(pill(page)).toHaveCount(0);
    await page.reload();
    await expect(card(page)).toHaveCount(0);
  });
});

test.describe('on a phone (375 px, touch)', () => {
  test.use({ viewport: { width: 375, height: 740 }, hasTouch: true });

  /** No sideways scroll, the card on screen and clear of the button to press. */
  async function fits(page: Page, press?: string) {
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
    if (!press) return;
    await expect
      .poll(async () => {
        const a = (await page.locator(`#content [data-demo="${press}"]`).boundingBox())!;
        const b = (await card(page).boundingBox())!;
        return b.y - (a.y + a.height);
      })
      .toBeGreaterThanOrEqual(0);
  }

  test('the card never covers the button to press', async ({ page }) => {
    await open(page);
    await fits(page);
    await button(page, S.next).tap();
    await atStop(page, 2);
    await fits(page, 'play-move');
    await button(page, S.doIt).focus();
    await page.keyboard.press('ArrowRight');
    await atStop(page, 3);
    await fits(page);
    await pick(page);
    for (const [n, press] of [
      [4, COMPARE],
      [5, 'ask-weakest'],
      [6, 'report-tab'],
    ] as const) {
      if (n > 4) {
        await button(page, S.doIt).or(button(page, S.next)).focus();
        await page.keyboard.press('ArrowRight');
      }
      await atStop(page, n);
      await fits(page, press);
    }
  });
});

test.describe('a shared result', () => {
  test('takes only a known route, pick and guess', async ({ request }) => {
    for (const query of [
      '',
      'route=fan&pick=A',
      'route=scout&pick=Z',
      'route=scout&pick=A&guess=1.5',
    ])
      expect((await request.get(`/demo/card?${query}`)).status()).toBe(400);
    // The fixture has none of the cast: the site's own picture stands in, and there is no page.
    const image = await request.get('/demo/card?route=scout&pick=A&guess=12');
    expect(image.headers()['content-type']).toBe('image/png');
    expect((await request.get('/demo/result?route=scout&pick=A')).status()).toBe(404);
    expect((await request.get('/demo/result?route=scout&pick=Z')).status()).toBe(404);
  });
});
