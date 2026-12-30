import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { DemoScript, DemoStop } from '../components/demo/types';
import { strings } from '../lib/strings';
import { FIRST_SEED, playSeasons } from '../lib/demo/seasons';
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
    total: 30,
    mids: 12,
    young: 8,
    left: 4,
    minutes: 900,
    age: 26,
    percentile: 80,
    search: '/?minMinutes=0',
    date: '5 September 2015',
    home: 'Town',
    away: 'City',
    homeScore: 2,
    awayScore: 1,
  };
  const figures = {
    rating: 7.2,
    defensive: 6,
    headers: 2,
    passPct: 81,
    progressive: 3,
    counterpressures: 4,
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
      id: 'where',
      href: `/players/${id}${q}`,
      target: 'pitch-maps',
      act: 'press',
      press: 'defensive-tab',
      open: 'pitch-tab',
      keep: 'pitch-maps [role="img"]',
      tabs: true,
      seconds: 20,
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
      id: 'shortlist',
      // Over the page before it, as the real script has it.
      href: `/matches/${MATCH}/replay?moment=${moments[0]!.id}`,
      target: 'shortlist',
      act: 'shortlist',
      seconds: 35,
      facts,
    },
    {
      id: 'pick',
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
      id: 'met',
      href: `/matches/${MATCH}/replay?speed=5&at=2`,
      target: 'head-to-head',
      act: 'met',
      seconds: 35,
      facts,
      duel: {
        pick: { name: 'Newcomer A', team: 'Town A', minutes: 63, figures },
        target: { name: 'Holder', team: 'Town', minutes: 98, figures: { ...figures, rating: 6.5 } },
      },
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

/** What a screen reader and a low-vision visitor need of the page as it is now. */
async function noViolations(page: Page) {
  // Axe reads the blended colour of anything still fading in.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  // What fades in as it scrolls into view is no animation until it begins: wait for it to settle.
  await page.waitForFunction(
    () => {
      const now = [...document.querySelectorAll('[data-reveal]')]
        .map((el) => getComputedStyle(el).opacity)
        .join();
      const seen = document.body.dataset['faded'];
      document.body.dataset['faded'] = now;
      return seen === now;
    },
    undefined,
    { polling: 300 },
  );
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
  ).toEqual([]);
}

type Check = (page: Page) => Promise<void>;
const unchecked: Check = async () => {};

/** Asks the card to press the stop's button, once the page is able to answer it. */
async function doIt(page: Page, target: string) {
  await hydrated(page.locator(`#content [data-demo="${target}"]:visible`).first());
  await button(page, S.doIt).click();
}

/** Plays the move, then locks in a guess: the page keeps the xG to itself until then. */
async function guess(page: Page, check: Check) {
  const xg = page.locator('#content [data-demo-xg]').first();
  await expect(xg).toBeHidden();
  await doIt(page, 'play-move');
  const slider = card(page).getByRole('slider');
  await expect(slider).toBeVisible({ timeout: 20_000 });
  await expect(xg).toBeHidden();
  await check(page);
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

/** Works the three filters: the board cannot be skipped, and ends on the four. */
async function sift(page: Page) {
  await expect(button(page, S.next)).toHaveCount(0);
  const filters = card(page).locator('[data-sift]');
  await filters.first().click();
  // The card's own button puts on the next one.
  await button(page, S.doIt).click();
  await filters.nth(2).click();
  await expect(card(page).getByTestId('shortlist-count')).toHaveText('4');
  await expect(button(page, S.next)).toBeFocused();
  await expect(card(page)).toContainText(words(4).explore!);
  await button(page, S.next).click();
}

/** Opens the pitch maps and picks the defensive one. */
async function showDefending(page: Page) {
  await expect(lit(page)).toHaveAttribute('data-demo', 'pitch-tab');
  await doIt(page, 'pitch-tab');
  await expect(page.locator('#content [data-demo="pitch-maps"][data-demo-done]')).toBeVisible({
    timeout: 20_000,
  });
}

/** Says who had the better game, and waits for the rows to be in. */
async function call(page: Page) {
  await expect(card(page).getByTestId('duel-row')).toHaveCount(6);
  await expect(button(page, S.next)).toHaveCount(0);
  await card(page).locator('[data-call="pick"]').click();
  await expect(card(page)).toContainText(S.met.verdict(true, 'Newcomer A', '7.20', '6.50'));
  await expect(button(page, S.next)).toBeFocused();
  await expect(card(page)).toContainText(words(7).explore!);
}

async function walk(page: Page, check = unchecked) {
  await open(page);
  await expect(lit(page)).toHaveAttribute('data-demo', 'player');
  await check(page);
  await button(page, S.next).click();

  await atStop(page, 2);
  await showDefending(page);
  await expect(card(page)).toContainText(words(2).explore!);
  await button(page, S.next).click();

  await atStop(page, 3);
  await expect(page.locator('.demo-label')).toHaveText(S.press);
  await guess(page, check);
  await button(page, S.next).click();

  await atStop(page, 4);
  await sift(page);

  await atStop(page, 5);
  await check(page);
  await pick(page);

  await atStop(page, 6);
  await doIt(page, COMPARE);
  await expect.poll(() => path(page)).toBe('/compare');
  // Nothing is left to point at, so nothing is dimmed.
  await expect(page.locator('.demo-dim')).toHaveCount(0);
  await expect(card(page)).toContainText(words(6).explore!);
  await button(page, S.next).click();

  await atStop(page, 7);
  await call(page);
  await button(page, S.next).click();

  await atStop(page, 8);
  await doIt(page, 'ask-weakest');
  await expect(page.locator('#content [data-demo="ask"][data-demo-done]')).toBeVisible({
    timeout: 20_000,
  });
  await button(page, S.next).click();

  await atStop(page, 9);
  await expect(lit(page)).toHaveAttribute('data-demo', 'report-tab');
  await doIt(page, 'report-tab');
  await expect.poll(() => path(page), { timeout: 15_000 }).toMatch(/\/report$/);
  await button(page, S.next).click();

  await atStop(page, 10);
  await expect(card(page)).toContainText('You signed Newman.');
  // The made-up three have no story outside the data: the switch and what was said of them stand.
  await expect(card(page).getByRole('tab')).toHaveCount(3);
  await expect(card(page).getByRole('tabpanel')).toContainText(S.full.told);
  await expect(card(page).getByRole('link', { name: S.full.save })).toBeVisible();
  await expect(card(page).getByRole('link', { name: S.full.whatsapp })).toHaveAttribute(
    'target',
    '_blank',
  );
  await check(page);
  await card(page)
    .getByRole('tab', { name: /Newcomer B|^B/ })
    .click();
  await expect(card(page)).toHaveAccessibleDescription('If you had signed Newcomer B.');
  await expect(card(page).getByRole('img')).toHaveAttribute('src', /pick=B/);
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
    // The job, the sound switch and the way out, and round again.
    for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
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

  for (const scheme of ['light', 'dark'] as const) {
    test(`walk with reduced motion, with nothing for axe to report in the ${scheme} theme`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await page.addInitScript((s) => localStorage.setItem('scoutlens-theme', s), scheme);
      // The guess, the blind pick and full time are among them.
      await walk(page, noViolations);
    });
  }

  test('can be walked by keyboard alone, with focus on what comes next', async ({ page }) => {
    const press = (key = 'Enter') => page.keyboard.press(key);
    const next = button(page, S.next);
    const onward = async () => {
      await expect(next).toBeFocused({ timeout: 20_000 });
      await press();
    };
    const doItByKey = async (target: string) => {
      await hydrated(page.locator(`#content [data-demo="${target}"]:visible`).first());
      await expect(button(page, S.doIt)).toBeFocused({ timeout: 20_000 });
      await press();
    };
    await open(page);
    await onward();

    await atStop(page, 2);
    await doItByKey('pitch-tab');
    await onward();

    await atStop(page, 3);
    await doItByKey('play-move');
    const slider = card(page).getByRole('slider');
    await expect(slider).toBeFocused({ timeout: 20_000 });
    await press('ArrowRight');
    await expect(card(page)).toContainText(S.progress(3, script.stops.length));
    const lock = button(page, S.guess.lock);
    for (let i = 0; i < 4 && !(await lock.evaluate((el) => el === document.activeElement)); i++)
      await press('Tab');
    await expect(lock).toBeFocused();
    await press();
    await onward();

    await atStop(page, 4);
    await expect(button(page, S.doIt)).toBeFocused();
    for (let i = 0; i < 3; i++) await press();
    await onward();

    await atStop(page, 5);
    await expect(button(page, S.pick.choose('A'))).toBeFocused();
    await press();
    await onward();

    await atStop(page, 6);
    await doItByKey(COMPARE);
    await onward();

    await atStop(page, 7);
    await expect(card(page).locator('[data-call="pick"]')).toBeFocused();
    await press();
    await onward();

    await atStop(page, 8);
    await doItByKey('ask-weakest');
    await expect(page.locator('#content [data-demo="ask"][data-demo-done]')).toBeVisible({
      timeout: 20_000,
    });
    await onward();

    await atStop(page, 9);
    await doItByKey('report-tab');
    await expect.poll(() => path(page), { timeout: 15_000 }).toMatch(/\/report$/);
    await onward();

    await atStop(page, 10);
    const tabs = card(page).getByRole('tab');
    await expect(tabs.first()).toBeFocused();
    await press('ArrowRight');
    await expect(tabs.nth(1)).toBeFocused();
    await expect(card(page)).toContainText(S.progress(10, script.stops.length));
  });

  test('come back to a tab and to the board as they were left', async ({ page }) => {
    await open(page);
    await button(page, S.next).click();
    await atStop(page, 2);
    await showDefending(page);
    await button(page, S.next).click();
    await atStop(page, 3);
    await button(page, S.back).click();
    await atStop(page, 2);
    // Already done: the card opens the map again by itself.
    await expect(page.locator('#content [data-demo="pitch-maps"][data-demo-done]')).toBeVisible();
    await button(page, S.next).click();
    await atStop(page, 3);
    await button(page, S.next).or(button(page, S.doIt)).focus();
    await page.keyboard.press('ArrowRight');
    await atStop(page, 4);
    await card(page).locator('[data-sift="1"]').press('Enter');
    await page.reload();
    await atStop(page, 4);
    await expect(card(page).locator('[data-sift][aria-pressed="true"]')).toHaveCount(1);
    // The arrow does not skip the filters that are left.
    await button(page, S.doIt).focus();
    await page.keyboard.press('ArrowRight');
    await atStop(page, 4);
  });

  test('offer the same search on Home once the names are out', async ({ page }) => {
    await open(page);
    for (const n of [2, 3, 4]) {
      await button(page, S.next).or(button(page, S.doIt)).focus();
      await page.keyboard.press('ArrowRight');
      await atStop(page, n);
    }
    await sift(page);
    await atStop(page, 5);
    await button(page, S.pick.choose('A')).click();
    await card(page).getByRole('link', { name: S.shortlist.search }).click();
    await expect(page).toHaveURL(/minMinutes=0/);
    const back = page.getByRole('region', { name: S.pill.name });
    await back.getByRole('button', { name: S.pill.back }).click();
    await atStop(page, 5);
  });

  test('take the visitor’s own press, and Back returns to a stop already done', async ({
    page,
  }) => {
    await open(page);
    for (const n of [2, 3, 4]) {
      await button(page, S.next).or(button(page, S.doIt)).focus();
      await page.keyboard.press('ArrowRight');
      await atStop(page, n);
    }
    await sift(page);
    await atStop(page, 5);
    await pick(page);
    await atStop(page, 6);
    await (await hydrated(page.locator(`[data-demo="${COMPARE}"]`))).click();
    await expect.poll(() => path(page)).toBe('/compare');
    await expect(button(page, S.next)).toBeVisible();
    await page.goBack();
    await atStop(page, 6);
    await expect(button(page, S.next)).toBeVisible();
    await page.reload();
    await atStop(page, 6);
  });

  test('press the button by themselves after a wait', async ({ page }) => {
    await page.clock.install();
    await open(page);
    await button(page, S.next).click();
    await atStop(page, 2);
    await button(page, S.doIt).focus();
    await page.keyboard.press('ArrowRight');
    await atStop(page, 3);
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
    await atStop(page, 2);
    await button(page, S.doIt).focus();
    await page.keyboard.press('ArrowRight');
    await expect(card(page)).toHaveAccessibleName(words(3).opening);
    await expect(card(page)).toContainText(S.stalled, { timeout: 12_000 });
    await button(page, S.skipStalled).click();
    await atStop(page, 4);
  });
});

/** The analyst's stops over the fixture's own team, with made-up figures. */
function analystScript(): DemoScript {
  const team = 901;
  const facts = {
    team: 'Town',
    teamId: team,
    of: 20,
    points: 70,
    xpts: 55,
    xptsRank: 6,
    directness: 2,
    tilt: 17,
    pressing: 14,
    winner: 'Town',
    loser: 'City',
    scorer: 'Scorer',
    date: '5 September 2015',
    home: 'Town',
    away: 'City',
    homeScore: 2,
    awayScore: 1,
    shots: 80,
    goals: 6,
    faced: 200,
  };
  const href = (tab: string) => `/teams/${team}?tab=${tab}`;
  const match = (xg: number) => ({
    name: xg > 1 ? 'Town' : 'City',
    reds: 0,
    figures: {
      possession: 50,
      shots: 10,
      xg,
      corners: 4,
      passPct: 70,
      defensive: 21,
    },
  });
  const figures = { goals: 9, chances: 30, threat: 4.2, balls: 80, speed: 70, share: 40 };
  return {
    route: 'analyst',
    stops: [
      {
        id: 'points',
        href: href('overview'),
        target: 'team-season',
        act: 'guess',
        slider: { min: 20, max: 99, start: 70, answer: 55 },
        seconds: 30,
        facts,
      },
      {
        id: 'corners',
        href: href('insights'),
        target: 'set-pieces-map',
        act: 'press',
        press: 'corner-filter',
        tabs: true,
        seconds: 30,
        facts,
      },
      { id: 'mark', href: href('insights'), target: 'mark', act: 'mark', seconds: 45, facts },
      { id: 'plan', href: href('insights'), target: 'plan', act: 'plan', seconds: 45, facts },
      {
        id: 'how',
        href: href('insights'),
        target: 'head-to-head',
        act: 'met',
        teams: { pick: match(2.5), target: match(0.9) },
        seconds: 35,
        facts,
      },
      { id: 'ask', href: href('overview'), target: 'ask', act: 'ask', seconds: 30, facts },
      {
        id: 'gameplan',
        href: href('overview'),
        target: 'team-season',
        act: 'finish',
        seconds: 35,
        facts,
      },
    ],
    marks: (['A', 'B', 'C'] as const).map((key, i) => ({
      key,
      playerId: i + 1,
      name: `Marked ${key}`,
      figures,
    })),
    plans: [
      { key: 'A', id: 'press', facts },
      { key: 'B', id: 'backs', facts: { backs: 40, ga: 30, xga: 41.2 } },
      {
        key: 'C',
        id: 'corners',
        strongest: true,
        facts: { ...facts, rank: 19, lo: 11, hi: 20 },
      },
    ],
  };
}

test.describe('the analyst’s stops', () => {
  test('walk from the season to the game plan', async ({ page }) => {
    const analyst = analystScript();
    await serve(page, [analyst]);
    // The answer itself is the chat's own business; only that it is asked and shown.
    await page.route('**/ai/chat', (route) =>
      route.fulfill({ json: { text: 'At the back.', insight_source: 'computed' } }),
    );
    const at = async (n: number) => {
      const title = S.stop({ ...analyst.stops[n - 1]!, facts: { ...analyst.stops[n - 1]!.facts } });
      await expect(card(page)).toHaveAccessibleName(title.title, { timeout: 15_000 });
    };
    await page.goto('/?demo=analyst');

    await at(1);
    const answer = page.locator('#content [data-demo-xpts]').first();
    await expect(answer).toBeHidden();
    await card(page).getByRole('slider').fill('60');
    await button(page, S.guess.lock).click();
    await expect(answer).toBeVisible();
    await button(page, S.next).click();

    await at(2);
    await doIt(page, 'corner-filter');
    await expect(
      page.locator('#content [data-demo="set-pieces-map"][data-demo-done]'),
    ).toBeVisible();
    await button(page, S.next).click();

    await at(3);
    await expect(button(page, S.next)).toHaveCount(0);
    await card(page).locator('[data-mark="B"]').click();
    await button(page, S.next).click();

    await at(4);
    await noViolations(page);
    await card(page).locator('[data-plan="A"]').click();
    await expect(card(page).getByTestId('plan-C')).toContainText(S.plan.strongest);
    await noViolations(page);
    await button(page, S.next).click();

    await at(5);
    await card(page).locator('[data-call="pick"]').click();
    await expect(card(page).getByTestId('duel-row')).toHaveCount(6);
    await button(page, S.next).click();

    await at(6);
    await card(page).locator('[data-ask]').click();
    await expect(card(page).getByTestId('demo-answer')).toContainText('At the back.');
    await button(page, S.next).click();

    await at(7);
    await expect(card(page).getByRole('tab')).toHaveCount(3);
    await expect(card(page).getByRole('tabpanel')).toContainText(S.full.marked('Marked B'));
    await card(page)
      .getByRole('tab', { name: /Corners/ })
      .click();
    await expect(card(page).getByRole('img')).toHaveAttribute('src', /route=analyst&pick=C&mark=B/);
    await noViolations(page);
  });
});

/** Leicester's id in the data, which the lanes and the seasons pick out. */
const OURS = 22;
const RIVALS = [901, 902, 903, 904];

/** Town trail City until match 23, then lead to the end. */
function madeUpRace(): DemoScript['race'] {
  const names = ['Town', 'City', 'Rovers', 'United', 'Athletic'];
  const points = (i: number, m: number) =>
    i === 0
      ? Math.min(2 * m, m + 22) + (m >= 23 ? m - 22 : 0)
      : (2 - 0.2 * i) * m + (i === 1 ? 1 : 0);
  const clubs = names.map((name, i) => ({
    teamId: i === 0 ? OURS : RIVALS[i - 1]!,
    name,
    points: Array.from({ length: 38 }, (_, m) => Math.round(points(i, m + 1))),
    places: Array.from({ length: 38 }, (_, m) =>
      i === 0 ? (m + 1 >= 23 ? 1 : 2) : i === 1 ? (m + 1 >= 23 ? 2 : 1) : i + 1,
    ),
  }));
  return { clubs, topForGood: 23 };
}

/** Two clubs a match, each home and away, the first the stronger at home. */
function madeUpSeason(): DemoScript['seasons'] {
  const ids = [OURS, ...RIVALS];
  const games: number[] = [];
  ids.forEach((_, home) =>
    ids.forEach((_, away) => {
      if (home !== away) games.push(home, away, 450, 300);
    }),
  );
  return { ids, names: ['Town', 'City', 'Rovers', 'United', 'Athletic'], games };
}

/** The fan's stops in the card over the fixture's own team, with made-up figures. */
function fanScript(): DemoScript {
  const seasons = madeUpSeason()!;
  const facts = {
    team: 'Town',
    points: 70,
    xpts: 55,
    over: 15,
    xptsRank: 6,
    of: 20,
    xgRank: 2,
    qualityRank: 3,
    directRank: 1,
    tilt: 17,
    saved: 9,
    xg: 8,
    topForGood: 23,
    titles: playSeasons(seasons, FIRST_SEED).clubs.find((c) => c.teamId === OURS)!.titles,
  };
  const href = '/teams/901?tab=overview';
  const at = (id: string, act: DemoScript['stops'][number]['act'], target = id) => ({
    id,
    href,
    target,
    act,
    seconds: 30,
    facts,
  });
  return {
    route: 'fan',
    stops: [
      at('vote', 'vote'),
      at('fastest', 'quick', 'quickest'),
      at('race', 'race', 'title-race'),
      at('seasons', 'seasons'),
      at('club', 'club'),
      at('champions', 'finish', 'team-season'),
    ],
    strikers: (['A', 'B', 'C', 'D'] as const).map((key, i) => ({
      key,
      playerId: i + 1,
      name: `Striker ${key}`,
      percentile: [40, 30, 98, 10][i]!,
      runs: 50,
    })),
    race: madeUpRace()!,
    seasons,
  };
}

test.describe('the fan’s stops', () => {
  test('walk from the vote to the score', async ({ page }) => {
    test.setTimeout(90_000);
    const fan = fanScript();
    await serve(page, [fan]);
    await page.route('**/demo/club*', (route) =>
      route.fulfill({
        json: {
          teamId: 902,
          name: 'Rovers',
          place: 3,
          of: 5,
          points: 60,
          over: -4,
          overRank: 4,
          scorer: { playerId: 1, name: 'Sam Scorer', goals: 19 },
          goal: {
            scorer: 'Sam Scorer',
            opponent: 'City',
            xg: 0.03,
            date: '6 February 2016',
            href: '/teams/901?tab=overview',
          },
        },
      }),
    );
    await page.goto('/?demo=fan');

    await expect(card(page)).toHaveAccessibleName(S.stop(fan.stops[0]!).title, {
      timeout: 15_000,
    });
    await expect(button(page, S.next)).toHaveCount(0);
    await expect(card(page).getByTestId('score')).toHaveCount(0);
    await card(page).locator('[data-vote="luck"]').click();
    await button(page, S.next).click();

    await expect(card(page).locator('[data-quick]')).toHaveCount(4);
    await expect(card(page).getByTestId('score')).toHaveText(S.score.chip(0));
    await expect(button(page, S.next)).toHaveCount(0);
    await noViolations(page);
    await card(page).locator('[data-quick="C"]').press('Enter');
    await expect(card(page).getByTestId('score')).toHaveText(S.score.chip(2));
    await noViolations(page);
    await button(page, S.next).click();

    // The race stops halfway; the answers take focus and then a press.
    await expect(card(page).locator('[data-race="23"]')).toBeFocused();
    await expect(card(page)).toContainText(S.race.halfway(20, 'City'), { timeout: 15_000 });
    await expect(button(page, S.next)).toHaveCount(0);
    await noViolations(page);
    await page.keyboard.press('Enter');
    await expect(card(page)).toContainText(S.race.verdict(true, 23, 3).split(' Champions')[0]!, {
      timeout: 20_000,
    });
    await expect(button(page, S.next)).toBeFocused();
    await expect(card(page).getByTestId('score')).toHaveText(S.score.chip(4));
    await noViolations(page);
    await button(page, S.next).click();

    await expect(card(page).getByRole('slider')).toBeFocused();
    await noViolations(page);
    await card(page).locator('[data-play]').click();
    await expect(button(page, S.next)).toBeFocused({ timeout: 20_000 });
    await expect(card(page).getByTestId('seasons-club')).toHaveCount(5);
    const titles = fan.stops.at(-1)!.facts['titles'] as number;
    await expect(card(page).getByTestId('seasons-count')).toHaveText(String(titles));
    await expect(card(page)).toContainText(S.seasons.result(titles, 500));
    await noViolations(page);
    await card(page).locator('[data-play]').click();
    await expect(card(page)).toContainText(`Your score keeps the first, ${titles}.`, {
      timeout: 20_000,
    });
    await button(page, S.next).click();

    await expect(card(page).locator('[data-club]')).toHaveCount(5);
    await expect(button(page, S.next)).toHaveCount(0);
    await noViolations(page);
    await card(page).locator('[data-club="902"]').click();
    await expect(card(page).getByTestId('club-card')).toContainText('Sam Scorer, 19 goals');
    await noViolations(page);
    await button(page, S.next).click();

    await expect(card(page).getByRole('tab')).toHaveCount(2);
    await expect(card(page).getByRole('tab', { selected: true })).toContainText(S.sides.luck.name);
    await expect(card(page).getByTestId('final-score')).toContainText('out of 10');
    await card(page)
      .getByRole('tab', { name: new RegExp(S.sides.skill.name) })
      .click();
    await expect(card(page).getByRole('tabpanel')).toContainText(S.sides.skill.verdict);
    await expect(card(page).getByRole('button', { name: S.score.challenge })).toBeVisible();
    // The card carries the vote and the answers, whichever side is being read.
    await expect(card(page).getByRole('img')).toHaveAttribute(
      'src',
      /route=fan&pick=B&quick=C&race=23&titles=500&club=902$/,
    );
    await noViolations(page);
  });
  for (const { width, reducedMotion } of [
    { width: 1280, reducedMotion: 'no-preference' },
    { width: 360, reducedMotion: 'reduce' },
  ] as const) {
    test(`give a goal the screen and hand the pitch back, ${width} px`, async ({
      page,
      request,
    }) => {
      await page.setViewportSize({ width, height: 740 });
      await page.emulateMedia({ reducedMotion });
      const { moments } = await read<{
        moments: { id: number; goal: boolean; score_after: { home: number; away: number } }[];
      }>(request, `/matches/${MATCH}/moments`);
      const goal = moments.find((m) => m.goal)!;
      const href = `/matches/${MATCH}/replay?moment=${goal.id}`;
      const facts = { first: 'Keeper', scorer: 'Scorer', seconds: 9, opponent: 'City' };
      const stops: DemoStop[] = [
        {
          id: 'record',
          href,
          target: 'moment',
          press: 'play-move',
          keep: 'moment-pitch',
          act: 'press',
          matchday: true,
          seconds: 40,
          facts,
        },
        { ...fanScript().stops.at(-1)!, id: 'champions' },
      ];
      await serve(page, [{ route: 'fan', stops }]);
      await page.goto('/?demo=fan');

      const board = page.getByTestId('matchday-board');
      const lifted = page.locator('html[data-demo-matchday]');
      const stage = page.locator('#content [data-demo-stage]');
      const play = page.locator('#content [data-demo="play-move"]');
      const goals = async () => {
        const [, home, away] = /(\d+), .* (\d+)$/.exec(
          await board.getByRole('status').innerText(),
        )!;
        return Number(home) + Number(away);
      };
      await expect(board).toBeVisible({ timeout: 15_000 });
      await expect(stage).toHaveCSS('position', 'fixed');
      const all = goal.score_after.home + goal.score_after.away;
      expect(await goals()).toBe(all - 1);
      // Over the card, on screen and still the page's own button.
      await expect(play).toBeInViewport({ ratio: 1 });
      const [under, over] = [(await card(page).boundingBox())!, (await play.boundingBox())!];
      expect(under.y).toBeGreaterThanOrEqual(over.y + over.height);
      await noViolations(page);

      await expect(button(page, S.doIt)).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(board).toHaveAttribute('data-goal', '', { timeout: 20_000 });
      expect(await goals()).toBe(all);
      const paper = page.getByTestId('matchday-paper');
      await expect(paper).toHaveCount(reducedMotion === 'reduce' ? 0 : 1);
      await expect(paper).toHaveCount(0);
      await expect(button(page, S.next)).toBeFocused();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0);
      await noViolations(page);

      await button(page, S.lookAround).click();
      await expect(lifted).toHaveCount(0);
      await expect(stage).toHaveCSS('position', 'static');
      await page.getByRole('button', { name: new RegExp(S.pill.back) }).click();
      await expect(lifted).toHaveCount(1);
      await page.reload();
      await expect(lifted).toHaveCount(1, { timeout: 15_000 });
      await button(page, S.close).click();
      await expect(lifted).toHaveCount(0);
      await expect(board).toHaveCount(0);
      await expect(stage).toHaveCSS('position', 'static');
    });
  }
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

for (const width of [360, 390])
  test.describe(`on a phone (${width} px, touch)`, () => {
    test.use({ viewport: { width, height: 740 }, hasTouch: true });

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
          return (
            box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= 740
          );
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
      const arrow = async () => {
        await button(page, S.doIt).or(button(page, S.next)).focus();
        await page.keyboard.press('ArrowRight');
      };
      await open(page);
      await fits(page);
      await button(page, S.next).tap();
      await atStop(page, 2);
      await fits(page, 'pitch-tab');
      await arrow();
      await atStop(page, 3);
      await fits(page, 'play-move');
      await arrow();
      await atStop(page, 4);
      await fits(page);
      await sift(page);
      await atStop(page, 5);
      await fits(page);
      await pick(page);
      for (const [n, press] of [
        [6, COMPARE],
        [7, undefined],
        [8, 'ask-weakest'],
        [9, 'report-tab'],
      ] as const) {
        if (n > 6) await arrow();
        await atStop(page, n);
        await fits(page, press);
        if (n === 7) {
          await call(page);
          await fits(page);
        }
      }
    });
  });

test.describe('a shared result', () => {
  test('takes only a known route, pick and guess', async ({ request }) => {
    for (const query of [
      '',
      'route=fan&pick=C',
      'route=fan&pick=A&race=39',
      'route=fan&pick=A&titles=1001',
      'route=scout&pick=A&club=22',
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
