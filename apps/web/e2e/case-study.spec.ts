/**
 * The case study in a real browser, over the invented study the seed writes into the fixture
 * database. Every expected name and figure is read from the API, so the specs hold whatever the
 * study says.
 *
 * Design position: the reveal is driven by real scrolling and awaited through
 * `data-reveal-state`, never by fixed waits or the seek event. Looks are inside `#content`.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { CaseStudy, CaseStudyResult } from '../lib/api';
import { CASE_STUDY_FILES, CASE_STUDY_PATH } from '../lib/repo-url';
import { hydrated } from './hydration';

async function theStudy(request: APIRequestContext): Promise<CaseStudy> {
  const result = (await (await request.get('/api/case-study')).json()) as CaseStudyResult;
  expect(result.study, 'the seed fills the fixture database').not.toBeNull();
  return result.study!;
}

const stageOf = (page: Page) => page.locator('#content [data-part="stage"]');
const profileOf = (study: CaseStudy, id: number) =>
  `/players/${id}?comp=${encodeURIComponent(study.comp_season)}`;

/** Every value `data-reveal-state` takes, in order, however fast it changes. */
async function recordStates(page: Page) {
  await page.addInitScript(() => {
    const old: (string | null)[] = [];
    Object.assign(window, { revealHistory: old });
    new MutationObserver((records) => {
      for (const record of records) old.push(record.oldValue);
    }).observe(document, {
      subtree: true,
      attributeFilter: ['data-reveal-state'],
      attributeOldValue: true,
    });
  });
  return async () => {
    const old = await page.evaluate(
      () => (window as unknown as { revealHistory: (string | null)[] }).revealHistory,
    );
    const now = await stageOf(page).getAttribute('data-reveal-state');
    return [...old, now].filter((s, i, all) => s !== null && s !== all[i - 1]);
  };
}

/** Wheels down like a reader until the board starts to play, then leaves it alone. */
async function scrollToTheReveal(page: Page) {
  const stage = stageOf(page);
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width / 2, height / 2);
  await expect
    .poll(
      async () => {
        const state = await stage.getAttribute('data-reveal-state');
        if (state !== 'playing' && state !== 'done') await page.mouse.wheel(0, 120);
        return state;
      },
      { intervals: [60], timeout: 40_000 },
    )
    .toMatch(/^(playing|done)$/);
}

test('sends the headline and the answer in the first HTML', async ({ request }) => {
  const html = await (await request.get(CASE_STUDY_PATH)).text();
  const heading = html.search(/players? that goals and assists walked right past\.<\/h1>/);
  const answer = html.indexOf('data-part="answer"');
  expect(heading).toBeGreaterThan(-1);
  expect(answer).toBeGreaterThan(heading);
  // Late content is streamed in hidden blocks and swapped in by a script, in a later paint.
  expect(html.slice(0, answer)).not.toMatch(/<div hidden[^>]* id="S:/);
});

for (const [name, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 375, height: 812 }],
] as const) {
  test(`plays the season once as the reader scrolls, then again on request (${name})`, async ({
    page,
    request,
  }) => {
    test.slow();
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (error) => errors.push(error.message));
    const study = await theStudy(request);
    const states = await recordStates(page);
    await page.setViewportSize(viewport);
    await page.goto(CASE_STUDY_PATH);
    const stage = stageOf(page);
    // Rewound while still below the fold.
    await expect(stage).toHaveAttribute('data-reveal-state', 'waiting');

    await scrollToTheReveal(page);
    await expect(stage).toHaveAttribute('data-reveal-state', 'done', { timeout: 15_000 });
    expect(await states()).toEqual(['finished', 'waiting', 'dropping', 'playing', 'done']);
    const closing = stage.locator('[data-part="closing"]');
    await expect(closing).toBeInViewport();
    await expect(closing).toHaveCSS('opacity', '1');
    await expect(page.locator('#content [data-part="result"]')).toHaveCount(study.players.length);

    await stage.getByRole('button', { name: 'Play again' }).click();
    await expect(stage).toHaveAttribute('data-reveal-state', 'playing');
    await expect(stage).toHaveAttribute('data-reveal-state', 'done', { timeout: 15_000 });
    expect(errors).toEqual([]);
  });
}

test('with reduced motion the board is finished and unpinned, the cards a list', async ({
  page,
  request,
}) => {
  const study = await theStudy(request);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(CASE_STUDY_PATH);
  await hydrated(page.locator('#content [data-part="pick"] button').first());
  await page.waitForLoadState('networkidle');
  const stage = stageOf(page);
  await expect(stage).not.toHaveAttribute('data-reveal-state');
  await expect(stage.locator('[data-part="board"]')).not.toHaveCSS('position', 'sticky');
  await expect(stage.locator('[data-part="replay"]')).toBeHidden();
  await expect(stage.locator('[data-part="closing"]')).toBeVisible();
  await expect(stage.getByRole('list').getByRole('article')).toHaveCount(study.players.length);
  expect(await stage.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('shows the whole story, finished', async ({ page, request }) => {
    const study = await theStudy(request);
    await page.goto(CASE_STUDY_PATH);
    const content = page.locator('#content');
    await expect(content.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(content.locator('[data-part="answer"]')).toBeVisible();
    await expect(
      content.locator('[data-part="board"] svg[data-orientation="horizontal"]'),
    ).toBeVisible();
    await expect(content.locator('[data-part="board"]')).not.toHaveCSS('position', 'sticky');
    await expect(content.locator('[data-part="replay"]')).toBeHidden();
    await expect(content.locator('[data-part="card"]')).toHaveCount(study.players.length);
    await expect(content.locator('[data-part="result"]')).toHaveCount(study.players.length);
  });
});

test('switches the list by keyboard and shows a pick on focus', async ({ page, request }) => {
  const study = await theStudy(request);
  await page.goto(CASE_STUDY_PATH);
  const content = page.locator('#content');
  const radios = content.getByRole('group', { name: 'List to show' }).getByRole('radio');
  await (await hydrated(radios.first())).focus();
  const onBoard = (rule: string) =>
    study.picks.filter(
      (p) => p.rule === rule && p.counted && !p.barely_played && p.percentile !== null,
    ).length;
  const picks = content.locator('[data-part="pick"] button');
  await expect(picks).toHaveCount(onBoard('scoutlens'));

  await page.keyboard.press('ArrowRight');
  await expect(radios.nth(1)).toBeChecked();
  await expect(picks).toHaveCount(onBoard(await radios.nth(1).inputValue()));

  await picks.first().focus();
  await expect(picks.first()).toHaveAttribute('aria-expanded', 'true');
  await expect(content.getByRole('link', { name: 'Profile', exact: true })).toHaveAttribute(
    'href',
    /^\/players\/\d+\?comp=/,
  );
  await page.keyboard.press('Escape');
  await expect(picks.first()).toHaveAttribute('aria-expanded', 'false');
});

test('shows what was added later, tagged, at phone width without scrolling sideways', async ({
  page,
  request,
}) => {
  const study = await theStudy(request);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(CASE_STUDY_PATH);
  const content = page.locator('#content');
  const chart = content.locator('[data-view="vaep_danger_stopped"]');
  await expect(chart.getByText('Added later').first()).toBeVisible();
  await expect(chart.locator('li[data-rule="combined"]')).toBeVisible();
  await expect(content.locator('[data-part="danger-notes"] li')).toHaveCount(4);
  await expect(content.locator('[data-part="combined"] li')).toHaveCount(4);
  await expect(content.locator('[data-part="result-danger"]')).toHaveCount(study.players.length);
  await expect(content.locator('[data-part="original-ratings"]')).toBeVisible();

  const choice = content.getByRole('radio', { name: 'Combined shortlist Added later' });
  await (await hydrated(choice)).focus();
  await page.keyboard.press('Space');
  await expect(choice).toBeChecked();
  await expect(content.locator('[data-part="sources"]')).toContainText('From goals plus assists');
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(375);
});

test('leads with the finds and keeps the official result in reach, on a phone too', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(CASE_STUDY_PATH);
  const content = page.locator('#content');
  await expect(content.getByRole('heading', { level: 1 })).toContainText('walked right past');
  await expect(content.locator('[data-part="answer"]')).toContainText('The official result is');
  await expect(content.locator('[data-part="tally"] li')).not.toHaveCount(0);
  await expect(content.locator('[data-part="finds"] li')).not.toHaveCount(0);
  await content.getByRole('link', { name: /^See the .* we asked about$/ }).click();
  await expect(
    content.getByRole('heading', { level: 2, name: 'Would ScoutLens have found them?' }),
  ).toBeInViewport();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(375);
});

test('links each player to the profile and the evidence to the repository', async ({
  page,
  request,
}) => {
  const study = await theStudy(request);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(CASE_STUDY_PATH);
  const content = page.locator('#content');
  const links = content.locator('[data-part="card"]').getByRole('link');
  await expect(links).toHaveCount(study.players.length);
  for (const player of study.players) {
    await expect(
      content.getByRole('link', { name: `Open ${player.player_name}’s profile` }),
    ).toHaveAttribute('href', profileOf(study, player.player_id));
  }
  for (const file of Object.values(CASE_STUDY_FILES)) {
    // The rules are linked twice: from the three steps and from the evidence.
    await expect(content.locator(`a[href$="/blob/main/${file}"]`).first()).toHaveAttribute(
      'href',
      /^https:\/\/github\.com\/[^/]+\/[^/]+\/blob\/main\//,
    );
  }

  const first = await links.first().getAttribute('href');
  await links.first().click();
  await expect(page).toHaveURL(new RegExp(`${first!.replace('?', '\\?')}$`));
  await expect(page.getByTestId('card-radar')).toBeVisible();
});

test('is reached from the bar, the phone menu and the palette', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/teams');
  const link = page.getByRole('navigation', { name: 'Primary' }).getByRole('link', {
    name: 'Case study',
  });
  await (await hydrated(link)).click();
  await expect(page).toHaveURL(new RegExp(`${CASE_STUDY_PATH}$`));
  await expect(link).toHaveAttribute('aria-current', 'page');

  await page.goto('/teams');
  await hydrated(link);
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: /Search players/ }).fill('found them');
  await page.getByRole('option', { name: /Case study/ }).click();
  await expect(page).toHaveURL(new RegExp(`${CASE_STUDY_PATH}$`));

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/teams');
  const menu = page.getByRole('button', { name: 'Open menu' });
  await (await hydrated(menu)).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Case study' }).click();
  await expect(page).toHaveURL(new RegExp(`${CASE_STUDY_PATH}$`));
});

test('serves its own 1200x630 preview image', async ({ page, request }) => {
  await page.goto(CASE_STUDY_PATH);
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
    'content',
    'summary_large_image',
  );
  const address = await page.locator('meta[property="og:image"]').getAttribute('content');
  const url = new URL(address ?? '', page.url());
  const res = await request.get(new URL(url.pathname + url.search, page.url()).toString());
  expect(res.headers()['content-type']).toContain('image/png');
  const png = await res.body();
  expect(png.readUInt32BE(16)).toBe(1200);
  expect(png.readUInt32BE(20)).toBe(630);
  // Not the site-wide picture, which is what a failed or build-time render would serve.
  expect(png.equals(await (await request.get('/og.png')).body())).toBe(false);
});
