/**
 * Walks the demo on the real data, which the browser tests do not have.
 *   node apps/web/scripts/demo-check.mjs            every route
 *   node apps/web/scripts/demo-check.mjs analyst    one route
 *
 * Every pick, on a desktop and on phones 390 and 360 px wide, plus the first pick at other desktop
 * widths. It fails on a stop that does not come, on the card lying over what a stop is about or over
 * the button to press, on a console error and on any call to an AI provider: both providers are pointed at a trap here, with dummy keys. Screenshots go
 * to .plan/shots, which is not committed. It builds the web app first.
 */
import { chromium } from '@playwright/test';
import { execSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withServers } from './lib/serve.mjs';

const webDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
const shots = resolve(webDir, '..', '..', '.plan', 'shots');
const ROUTES = ['scout', 'analyst', 'fan'];
const asked = process.argv[2];
if (asked && !ROUTES.includes(asked))
  throw new Error(`No walk for "${asked}": ${ROUTES.join(' or ')}.`);
const routes = asked ? [asked] : ROUTES;

const TITLES = {
  target: 'This is who you are replacing',
  where: 'See where he wins it',
  move: 'Watch him win it',
  shortlist: 'Cut the league down',
  pick: 'Blind pick',
  compare: 'Head to head',
  met: 'The day he met Kanté',
  desk: 'Ask for the weakness',
  report: 'One page for the manager',
  finish: 'Full time',
  points: 'How good were they?',
  style: 'They do not want the ball',
  weapon: 'This is what you must stop',
  mark: 'Who do you mark?',
  plan: 'Where do you hurt them?',
  corners: 'See where corners hurt them',
  proof: 'Someone did beat them',
  how: 'Arsenal beat them. How?',
  ask: 'Ask for the weak spot',
  gameplan: 'Full time',
  vote: 'Skill or luck?',
  record: 'Eleven games running',
  fastest: 'Who was quickest?',
  volley: 'The volley',
  mahrez: 'Mahrez beat his chances',
  race: 'The title race',
  'season-ask': 'Ask about the season',
  seasons: 'Play it 1,000 times',
  club: 'And your club?',
  champions: 'Full time',
};
const PHONE = { width: 390, height: 844 };
const SMALL_PHONE = { width: 360, height: 740 };
const desktop = (width) => ({ width, height: width === 1920 ? 1080 : width === 1440 ? 900 : 768 });
/**
 * A scout picks a player; an analyst marks the man and takes the plan of the same letter; a fan
 * votes, names a striker, answers the race, guesses the titles and picks a club by the same letter.
 */
const WALKS = [
  ...['A', 'B', 'C'].flatMap((pick) => [
    { pick, size: desktop(1366), theme: 'dark', shoot: pick === 'A' },
    { pick, size: PHONE, theme: 'dark', shoot: pick === 'A' },
    { pick, size: SMALL_PHONE, theme: 'dark', shoot: pick === 'A' },
  ]),
  { pick: 'A', size: desktop(1366), theme: 'light', shoot: true },
  { pick: 'A', size: PHONE, theme: 'light', shoot: true },
  { pick: 'A', size: desktop(1920), theme: 'light', shoot: true },
  ...[1280, 1440, 1920].map((w) => ({ pick: 'A', size: desktop(w), theme: 'dark', shoot: true })),
];

// Built every time: a walk of an older build would pass or fail for code that is not there.
if (!process.env.DEMO_BUILT) {
  console.log('Building the web app for the check');
  execSync('pnpm build', {
    cwd: webDir,
    stdio: 'ignore',
    env: { ...process.env, API_URL: 'http://localhost:3201' },
  });
}

/** Stands where the providers would: anything that reaches it is a failure. */
const calls = [];
const trap = createServer((request, response) => {
  calls.push(request.url);
  response.writeHead(503).end();
});
await new Promise((done) => trap.listen(0, '127.0.0.1', done));
const trapped = `http://127.0.0.1:${trap.address().port}`;
const keys = ['GROQ', 'GEMINI'].flatMap((name) =>
  ['', '_1', '_2', '_3', '_4', '_5', '_6', '_7', '_8', '_9'].map((n) => `${name}_API_KEY${n}`),
);
const apiEnv = {
  ...Object.fromEntries(keys.map((key) => [key, 'dummy'])),
  GROQ_BASE_URL: trapped,
  GEMINI_BASE_URL: trapped,
  // Saved answers are only given while AI is on.
  AI_ENABLED: '1',
  AI_SAVED_PAUSE: '0',
  LLM_USAGE_LOG_ENABLED: '0',
  LLM_LEDGER_DIR: mkdtempSync(join(tmpdir(), 'demo-check-')),
};

/** Waits for the scrolling and the card to stop moving. */
async function still(page) {
  await page.waitForFunction(
    () => {
      const card = document.querySelector('[data-variant="corner"]')?.getBoundingClientRect();
      const now = `${window.scrollY} ${card?.x} ${card?.y} ${card?.width} ${card?.height}`;
      const same = window.demoStill === now;
      window.demoStill = now;
      return same;
    },
    undefined,
    { polling: 400 },
  );
}

/**
 * How much of the element's top `share`, as far as it is on screen, lies under the card; and where
 * its top is.
 */
function covered(page, value, share = 1) {
  return page.evaluate(
    ([value, share]) => {
      const card = document.querySelector('[data-variant="corner"]').getBoundingClientRect();
      // As the card reads it: what follows a space is looked for inside the marked element.
      const [mark, ...inside] = value.split(' ');
      const selector = [`#content [data-demo="${mark}"]`, ...inside].join(' ');
      const el = [...document.querySelectorAll(selector)].find(
        (e) => e.getClientRects().length > 0,
      );
      if (!el) return { area: -1, top: 0 };
      const r = el.getBoundingClientRect();
      const top = Math.max(r.top, 56);
      const bottom = Math.min(r.top + r.height * share, window.innerHeight);
      const w = Math.max(0, Math.min(r.right, card.right) - Math.max(r.left, card.left));
      const h = Math.max(0, Math.min(bottom, card.bottom) - Math.max(top, card.top));
      return { area: Math.round(w * h), top: Math.round(r.top) };
    },
    [value, share],
  );
}

/** A stop that is all in the card shows all of itself. */
async function whole(card, what, name, fail) {
  const hidden = await card.evaluate((el) => el.scrollHeight - el.clientHeight);
  if (hidden > 0) fail(`${name}: ${what} scrolls by ${hidden}px`);
}

/** The day they met: called by keyboard, then the rows, the verdict and the match behind the card. */
async function headToHead({ page, card, button, name, phone, fail, marked }) {
  const pressed = (what) => page.screenshot({ path: join(shots, `${name}-4c-met-${what}.png`) });
  await card.locator('[data-call]').first().waitFor();
  if (await button('Next').count()) fail(`${name}: the day they met can be skipped uncalled`);
  await whole(card, 'the head to head', name, fail);
  await pressed('before');
  await card.locator('[data-call="pick"]').press('Enter');
  const verdict = card.getByRole('status').locator('span');
  await verdict.waitFor();
  // The rows come in one after another.
  await page.waitForTimeout(2200);
  await still(page);
  const rows = await card
    .getByTestId('duel-row')
    .evaluateAll((all) => all.map((row) => row.getAttribute('aria-label')));
  console.log(`${name}: ${rows.join('; ')}`);
  console.log(
    `${name}: ${await card
      .getByRole('status')
      .filter({ hasText: /rating/ })
      .innerText()}`,
  );
  if (rows.length !== 6 || rows.some((row) => /undefined|NaN|null/.test(row)))
    fail(`${name}: the head to head lacks figures`);
  await whole(card, 'the head to head, called', name, fail);
  await pressed('after');
  // A phone's page is under the card, which must not need the page scrolled.
  if (phone && (await card.boundingBox()).y < 0) fail(`${name}: the head to head is off screen`);
  await button('Look around').click();
  await page.locator('[data-demo-pill]').waitFor();
  await marked('kickoff').waitFor({ timeout: 30_000 });
  await page.getByRole('button', { name: /Back to the demo/ }).click();
  await card.getByText('Your call').waitFor();
}

/** What each of the three became, as full time tells it. */
const AFTER = {
  A: { short: 'Gueye', verdict: 'A big success', figures: ['99', '108', '£29m'] },
  B: { short: 'Coquelin', verdict: 'A success, in Spain', figures: ['89', '£12m', '1'] },
  C: { short: 'Kirchhoff', verdict: 'It did not work out', figures: ['7', '433', 'Dec 2016'] },
};

/** Full time turned to one of the three: the switch, his story and the result card must agree. */
async function about(card, key, pick, name, fail) {
  const { short, verdict, figures } = AFTER[key];
  const tab = await card.getByRole('tab', { selected: true }).innerText();
  if (!tab.includes(short)) fail(`${name}: the switch is on ${tab}, not ${short}`);
  if (tab.includes('your pick') !== (key === pick))
    fail(`${name}: "your pick" is on the wrong man`);
  const story = card.getByRole('tabpanel').getByTestId(`story-${key}`);
  const text = await story.innerText();
  for (const part of [verdict, ...figures, 'Not from ScoutLens data'])
    if (!text.includes(part)) fail(`${name}: ${short}'s story lacks ${part}`);
  const told = await story.getByTestId('told').innerText();
  for (const label of ['It likes', 'It warns', 'How sure'])
    if (!told.includes(label)) fail(`${name}: full time lacks "${label}"`);
  if (text.includes('Everton saw what you saw') !== (key === 'A' && pick === 'A'))
    fail(`${name}: "Everton saw what you saw" belongs to Gueye as the pick`);
  const lead = `${key === pick ? 'You signed' : 'If you had signed'} [^.]*${short}`;
  const said = await card.locator('[id^="radix"]').allTextContents();
  if (!new RegExp(lead).test(said.join(' '))) fail(`${name}: full time does not say "${lead}"`);
  const image = card.getByRole('img');
  const [src, alt] = [await image.getAttribute('src'), await image.getAttribute('alt')];
  if (!src.includes(`pick=${key}`) || !alt.includes(short))
    fail(`${name}: the result card is not ${short}'s (${src})`);
  const write = card.getByRole('link', { name: 'Message me on WhatsApp' });
  const href = await write.getAttribute('href');
  if (!href?.startsWith('https://wa.me/') || !decodeURIComponent(href).includes('Scout demo'))
    fail(`${name}: the WhatsApp link does not name the route`);
}

async function loaded(page) {
  await page.waitForFunction(() => {
    const img = document.querySelector('[data-variant="corner"] img');
    return img?.complete && img.naturalWidth === 1200;
  });
}

async function fullTime({ page, card, name, pick, phone, shoot, fail }) {
  const heights = new Set();
  // The pick's last, so what is left is what was picked.
  for (const key of [...Object.keys(AFTER).filter((k) => k !== pick), pick]) {
    await card.getByRole('tab', { name: new RegExp(AFTER[key].short) }).click();
    await card.getByRole('img').scrollIntoViewIfNeeded();
    await loaded(page);
    await card.evaluate((el) => el.scrollTo(0, 0));
    await still(page);
    await about(card, key, pick, name, fail);
    const [hidden, height] = await card.evaluate((el) => [
      el.scrollHeight - el.clientHeight,
      el.scrollHeight,
    ]);
    heights.add(height);
    if (!phone) {
      console.log(`${name}: full time about ${AFTER[key].short} scrolls by ${hidden}px`);
      if (hidden > 0) fail(`${name}: full time about ${AFTER[key].short} scrolls by ${hidden}px`);
    }
    if (shoot) {
      await page.screenshot({ path: join(shots, `${name}-7-full-${key}.png`) });
      if (phone) {
        await card.evaluate((el) => el.scrollTo(0, el.scrollHeight));
        await page.screenshot({ path: join(shots, `${name}-7-full-${key}-end.png`) });
      }
    }
  }
  if (!phone && heights.size !== 1)
    fail(`${name}: turning the switch moves the card (${[...heights].join(', ')})`);
}

/** Folds the demo, goes to another page, and comes back to the stop. */
async function wander(page, web, stop, { card, button, name, phone, fail, shot }) {
  const from = page.url();
  await button('Look around').click();
  const pill = page.locator('[data-demo-pill]');
  await pill.waitFor();
  if ((await card.count()) || (await page.locator('.demo-dim, .demo-ring').count()))
    fail(`${name}: looking around leaves the card or the dimming`);
  await page.goto(`${web}/teams`);
  await pill.waitFor();
  await page.getByTestId('team-row').first().waitFor();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await shot('4b-wandered');
  if (phone) {
    // Scrolled to the end, the page's last words clear the pill.
    const clearOf = await page.evaluate(() => {
      const last = document.querySelector('#content ~ footer').lastElementChild;
      const low = Math.max(
        ...[...last.querySelectorAll('*')].map((e) => e.getBoundingClientRect().bottom),
      );
      return document.querySelector('[data-demo-pill]').getBoundingClientRect().top - low;
    });
    if (clearOf < 0) fail(`${name}: the pill covers the page's foot (${Math.round(clearOf)}px)`);
  }
  await pill.getByRole('button', { name: /Back to the demo/ }).click();
  await page.waitForURL(from);
  await card.waitFor();
  console.log(`${name}: looked around at ${stop}`);
}

/** A browser of one size and theme on the demo, and what both routes' walks do with it. */
async function open(browser, web, route, { pick, size, theme, shoot }, fail) {
  const phone = size.width < 640;
  const prefix = route === 'scout' ? '' : `${route}-`;
  const screen = !phone ? size.width : size.width === PHONE.width ? 'phone' : `phone${size.width}`;
  const name = `${prefix}${screen}-${theme}-${pick}`;
  const context = await browser.newContext({
    viewport: size,
    hasTouch: phone,
    isMobile: phone,
    acceptDownloads: true,
  });
  await context.addInitScript((value) => {
    window.localStorage.setItem('scoutlens-theme', value);
  }, theme);
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && fail(`${name}: console: ${m.text()}`));
  const sounds = new Set();
  page.on('response', (r) => r.url().includes('/sounds/') && r.ok() && sounds.add(r.url()));
  page.on('request', (r) => r.url().endsWith('/api/ai/narrate') && fail(`${name}: a card summary`));
  page.on('pageerror', (e) => fail(`${name}: page error: ${e.message}`));

  const card = page.locator('[data-variant="corner"]');
  const button = (label) => card.getByRole('button', { name: label, exact: true });
  const marked = (value) => page.locator(`#content [data-demo="${value}"]:visible`).first();
  const shot = async (step) => {
    if (!shoot) return;
    await still(page);
    await page.screenshot({ path: join(shots, `${name}-${step}.png`) });
  };
  const at = async (id) => {
    await card.getByRole('heading', { name: TITLES[id], exact: true }).waitFor({ timeout: 30_000 });
    await still(page);
  };
  // A phone has room for only the top of a tall thing above the card: that part is what counts.
  const clear = async (value, when, onPhone = 1, onDesktop = 1) => {
    await still(page);
    const { area } = await covered(page, value, phone ? onPhone : onDesktop);
    if (area !== 0) fail(`${name}: ${when}: the card covers ${value} (${area})`);
  };

  /** Asks the card to press the page's button, which must be on screen and clear of the card. */
  const doIt = async () => {
    await page.locator('.demo-label').waitFor({ timeout: 30_000 });
    await still(page);
    const { area, off } = await page.evaluate(() => {
      const ring = document.querySelector('.demo-ring').getBoundingClientRect();
      const own = document.querySelector('[data-variant="corner"]').getBoundingClientRect();
      const w = Math.max(0, Math.min(ring.right, own.right) - Math.max(ring.left, own.left));
      const h = Math.max(0, Math.min(ring.bottom, own.bottom) - Math.max(ring.top, own.top));
      return {
        area: Math.round(w * h),
        off: ring.top < 0 || ring.left < 0 || ring.right > innerWidth || ring.bottom > innerHeight,
      };
    });
    const stop = await card.locator('h2').innerText();
    if (area > 0) fail(`${name}: ${stop}: the card covers the button to press (${area})`);
    if (off) fail(`${name}: ${stop}: the button to press is off screen`);
    await button('Do it for me').click();
  };

  /** Asks the card to press Play, and watches the move to its goal. */
  const playMove = async (shots_) => {
    await page.locator('.demo-label').waitFor();
    await clear('play-move', 'before the move');
    await shot(shots_);
    await doIt();
    await page.getByTestId('moment-position').filter({ hasText: 'Step 1' }).waitFor();
    const started = Date.now();
    if (phone) {
      await still(page);
      const pitch = await covered(page, 'moment-pitch');
      if (pitch.top < 56) fail(`${name}: the goal is off screen while the move plays`);
    }
    if (shoot) {
      await page.getByTestId('moment-position').filter({ hasText: 'Step 2' }).waitFor();
      await page.waitForTimeout(1200);
      await page.screenshot({ path: join(shots, `${name}-${shots_}-playing.png`) });
    }
    await page.locator('#content [data-demo="moment"][data-demo-goal]').waitFor();
    const took = Date.now() - started;
    console.log(`${name}: the ball is in after ${took}ms`);
    await page.locator('#content [data-demo="moment"][data-demo-done]').waitFor();
    return took;
  };

  const tools = { page, card, button, marked, shot, at, clear, doIt, playMove, sounds };
  return { ...tools, context, name, size, phone, pick, shoot, web, fail };
}

/** Runs one walk, and says where it stopped when it does not get to the end. */
async function attempt(kit, steps) {
  const { page, name, context, fail } = kit;
  try {
    await steps(kit);
    console.log(`${name}: walked`);
  } catch (e) {
    fail(`${name}: ${e.message.split('\n').slice(0, 3).join(' ')}`);
    await page.screenshot({ path: join(shots, `${name}-failed.png`) }).catch(() => {});
  } finally {
    await context.close();
  }
}

async function scoutWalk(kit) {
  const { page, card, button, marked, shot, at, clear, doIt, playMove, sounds } = kit;
  const { name, size, phone, pick, shoot, web, fail } = kit;
  await page.goto(`${web}/?demo=scout`);
  await at('target');
  await marked('rating-stats').waitFor();
  await clear('rating-stats', 'profile', 0.4);
  // One walk a screen size has the sound on: it must load and play without a complaint.
  if (shoot) await button('Stadium sound').click();
  await shot('1-profile');
  await button('Next').click();

  await at('where');
  await page.locator('.demo-label').waitFor();
  await shot('1b-where');
  await doIt();
  await page.locator('#content [data-demo="pitch-maps"][data-demo-done]').waitFor();
  await still(page);
  await page.waitForTimeout(800);
  await clear('pitch-maps [role="img"]', 'the defensive map', 0.9);
  await shot('1c-defending');
  await button('Next').click();

  await at('move');
  const took = await playMove('2-move');
  if (took < 4000 || took > 9000) fail(`${name}: the goal comes after ${took}ms`);
  const slider = card.getByRole('slider');
  await slider.waitFor();
  if (await page.locator('#content [data-demo-xg]').first().isVisible())
    fail(`${name}: the xG shows before the guess`);
  await clear('moment-pitch', 'after the move', 0.5);
  await shot('2-played');
  await slider.fill('30');
  await button('Lock it in').click();
  await card.getByTestId('guess-result').waitFor();
  await shot('2-answer');
  if (shoot && sounds.size !== 2) fail(`${name}: ${sounds.size} of 2 sounds loaded`);
  await button('Next').click();

  await at('shortlist');
  await shot('3a-board');
  for (const n of [1, 2, 3]) {
    await card.locator(`[data-sift="${n}"]`).click();
    await page.waitForTimeout(n === 1 ? 300 : 1200);
    if (n === 1) {
      await shot('3b-sweeping');
      await page.waitForTimeout(900);
    }
  }
  if ((await card.getByTestId('shortlist-count').innerText()) !== '4')
    fail(`${name}: the board does not end on four`);
  if (!phone) {
    const hidden = await card.evaluate((el) => el.scrollHeight - el.clientHeight);
    if (hidden > 0) fail(`${name}: the board scrolls by ${hidden}px`);
  }
  await shot('3c-four');
  await button('Next').click();

  await at('pick');
  await shot('3-pick');
  await button(`Pick ${pick}`).click();
  await card.getByText('Your pick').waitFor();
  await page.waitForTimeout(700);
  await shot('3-turned');
  await button('Next').click();

  await at('compare');
  await page.locator('.demo-label').waitFor();
  const row = await page.locator('[data-demo-here]').getAttribute('data-demo');
  // On a phone the row is taller than the room above the card: its foot may sit under it, never
  // its button.
  await clear(row, 'similar list', 0.9);
  await clear(row.replace('similar-', 'compare-'), 'before Compare');
  await doIt();
  await page.waitForURL(/\/compare/);
  await marked('compare')
    .getByText(/Progressive\s*passes/)
    .filter({ visible: true })
    .first()
    .waitFor();
  // The page scrolls to the radar once it has grown to its size.
  await page.waitForTimeout(1000);
  await clear('compare', 'after Compare', 0.4);
  const radar = await covered(page, 'compare');
  if (radar.top > size.height / 2) fail(`${name}: the radar is below the screen (${radar.top})`);
  await shot('4-compare');
  await wander(page, web, 'compare', { card, button, name, phone, fail, shot });
  await at('compare');
  await button('Next').click();

  await at('met');
  await headToHead({ page, card, button, name, phone, fail, marked });
  await button('Next').click();

  await at('desk');
  await page.locator('.demo-label').waitFor();
  await clear('ask-weakest', 'before asking');
  await doIt();
  await page.getByTestId('ask-answer').waitFor({ timeout: 30_000 });
  await clear('ask-answer', 'after asking');
  await shot('5-desk');
  await button('Next').click();

  await at('report');
  await page.locator('.demo-label').waitFor();
  await doIt();
  await page.waitForURL(/\/report/, { timeout: 30_000 });
  await page.getByTestId('report').waitFor();
  // The sheet's head and its summary: who, what stands out and what to worry about.
  // On the small phone a long name takes three lines of the sheet's head, and the screen is short.
  await clear('report-sheet', 'the report', size.width < PHONE.width ? 0.15 : 0.2);
  await shot('6-report');
  await button('Next').click();

  await at('finish');
  await fullTime({ page, card, name, pick, phone, shoot, fail });
  const src = await card.getByRole('img').getAttribute('src');
  await page.goto(`${web}${src.replace('/card?', '/result?')}`);
  await page.getByRole('link', { name: 'Try it yourself' }).waitFor();
  await page.waitForFunction(() => document.querySelector('#content img')?.naturalWidth === 1200);
  await shot('8-shared');
}

/** What each plan's full time says, by its letter. */
const PLANS = {
  A: { short: 'Press high', verdict: 'The risky one' },
  B: { short: 'Centre-backs', verdict: 'The thinnest case' },
  C: { short: 'Corners', verdict: 'The strongest of the three' },
};

/** Full time turned to one of the three plans: switch, story and result card must agree. */
async function aboutPlan(card, key, pick, name, fail) {
  const { short, verdict } = PLANS[key];
  const tab = await card.getByRole('tab', { selected: true }).innerText();
  if (!tab.includes(short)) fail(`${name}: the switch is on ${tab}, not ${short}`);
  if (tab.includes('your plan') !== (key === pick))
    fail(`${name}: "your plan" is on the wrong one`);
  const story = card.getByRole('tabpanel').getByTestId(`story-${key}`);
  const text = await story.innerText();
  for (const part of [verdict, 'It warns', 'How sure', 'Your man to mark'])
    if (!text.includes(part)) fail(`${name}: ${short}'s story lacks "${part}"`);
  if (/undefined|NaN|null/.test(text)) fail(`${name}: ${short}'s story lacks figures`);
  const src = await card.getByRole('img').getAttribute('src');
  if (!src.includes(`route=analyst&pick=${key}&mark=${pick}&guess=60`))
    fail(`${name}: the result card is not ${short}'s (${src})`);
  const href = await card
    .getByRole('link', { name: 'Message me on WhatsApp' })
    .getAttribute('href');
  if (!href?.startsWith('https://wa.me/') || !decodeURIComponent(href).includes('Analyst demo'))
    fail(`${name}: the WhatsApp link does not name the route`);
}

async function analystWalk(kit) {
  const { page, card, button, marked, shot, at, clear, doIt, playMove, sounds } = kit;
  const { name, phone, pick, shoot, web, fail } = kit;
  const answer = () => page.locator('#content [data-demo-xpts]').first();

  await page.goto(`${web}/?demo=analyst`);
  await at('points');
  await marked('team-season').waitFor();
  const slider = card.getByRole('slider');
  await slider.waitFor();
  if (await answer().isVisible()) fail(`${name}: the points show before the guess`);
  await clear('team-season', 'the season', 0.4);
  // One walk a screen size has the sound on: it must load and play without a complaint.
  if (shoot) await button('Stadium sound').click();
  await shot('1-points');
  await slider.fill('60');
  await button('Lock it in').click();
  await card.getByTestId('guess-result').waitFor();
  await answer().waitFor();
  await page.locator('[data-demo-here][data-demo="team-headline"]').waitFor();
  await clear('team-headline', 'the points answer', 0.6);
  console.log(`${name}: ${await card.getByTestId('guess-result').innerText()}`);
  await shot('1-answer');
  await button('Next').click();

  await at('style');
  await marked('team-style').waitFor();
  await page.waitForTimeout(800);
  await clear('team-style', 'how they play', 0.6);
  await shot('2-style');
  await wander(page, web, 'style', { card, button, name, phone, fail, shot });
  await at('style');
  await button('Next').click();

  await at('weapon');
  await playMove('3-weapon');
  await clear('moment-pitch', 'after the move', 0.5);
  await shot('3-played');
  if (shoot && sounds.size !== 2) fail(`${name}: ${sounds.size} of 2 sounds loaded`);
  await button('Next').click();

  await at('mark');
  if (await button('Next').count()) fail(`${name}: the man can be skipped unmarked`);
  await shot('4-mark-before');
  await card.locator(`[data-mark="${pick}"]`).click();
  await page.waitForTimeout(2200);
  const rows = await card
    .getByTestId('mark-row')
    .evaluateAll((all) => all.map((row) => row.getAttribute('aria-label')));
  console.log(`${name}: ${rows.join('; ')}`);
  if (rows.length !== 6 || rows.some((row) => /undefined|NaN|null/.test(row)))
    fail(`${name}: the three lack figures`);
  console.log(
    `${name}: ${await card.getByRole('status').filter({ hasText: 'marking' }).innerText()}`,
  );
  if (!phone) await whole(card, 'the man to mark', name, fail);
  await shot('4-mark-after');
  await button('Next').click();

  await at('plan');
  await shot('5-plan-before');
  await card.locator(`[data-plan="${pick}"]`).click();
  await card.getByText('Strongest evidence', { exact: true }).waitFor();
  await page.waitForTimeout(900);
  if (!phone) await whole(card, 'the plans', name, fail);
  await shot('5-plan-after');
  if (phone && shoot) {
    await card.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.screenshot({ path: join(shots, `${name}-5-plan-after-end.png`) });
  }
  await button('Next').click();

  await at('corners');
  await page.locator('.demo-label').waitFor({ timeout: 30_000 });
  await still(page);
  await clear('corner-filter', 'before Corners');
  await shot('6-corners');
  await doIt();
  await page.locator('#content [data-demo="set-pieces-map"][data-demo-done]').waitFor();
  await page.waitForTimeout(1200);
  await clear('set-piece-against', 'the shots they gave up', phone ? 0.6 : 1);
  await shot('6-corners-shown');
  await button('Next').click();

  await at('proof');
  await playMove('7-proof');
  await clear('moment-pitch', 'after the move', 0.5);
  await shot('7-proof-played');
  await button('Next').click();

  await at('how');
  await card.locator('[data-call]').first().waitFor();
  if (await button('Next').count()) fail(`${name}: the match can be skipped uncalled`);
  await whole(card, 'the two teams', name, fail);
  await shot('8-how-before');
  await card.locator('[data-call="pick"]').press('Enter');
  const verdict = card.getByRole('status').locator('span');
  await verdict.waitFor();
  await page.waitForTimeout(2200);
  console.log(`${name}: ${await verdict.innerText()}`);
  const figures = await card
    .getByTestId('duel-row')
    .evaluateAll((all) => all.map((row) => row.getAttribute('aria-label')));
  if (figures.length !== 6 || figures.some((row) => /undefined|NaN|null/.test(row)))
    fail(`${name}: the match lacks figures`);
  await whole(card, 'the two teams, called', name, fail);
  await shot('8-how-after');
  await button('Look around').click();
  await page.locator('[data-demo-pill]').waitFor();
  await shot('8-how-behind');
  await page.getByRole('button', { name: /Back to the demo/ }).click();
  await card.getByText('Your call').waitFor();
  await button('Next').click();

  await at('ask');
  await shot('9-ask');
  await card.locator('[data-ask]').click();
  await card.getByTestId('demo-answer').waitFor({ timeout: 30_000 });
  await still(page);
  console.log(`${name}: ${(await card.getByTestId('demo-answer').innerText()).split('\n')[0]}`);
  await shot('9-answer');
  await button('Next').click();

  await at('gameplan');
  const heights = new Set();
  // The chosen one last, so what is left is what was chosen.
  for (const key of [...Object.keys(PLANS).filter((k) => k !== pick), pick]) {
    await card.getByRole('tab', { name: new RegExp(PLANS[key].short) }).click();
    await card.getByRole('img').scrollIntoViewIfNeeded();
    await loaded(page);
    await card.evaluate((el) => el.scrollTo(0, 0));
    await still(page);
    await aboutPlan(card, key, pick, name, fail);
    const [hidden, height] = await card.evaluate((el) => [
      el.scrollHeight - el.clientHeight,
      el.scrollHeight,
    ]);
    heights.add(height);
    if (!phone && hidden > 0) fail(`${name}: full time about ${key} scrolls by ${hidden}px`);
    if (shoot) {
      await page.screenshot({ path: join(shots, `${name}-10-full-${key}.png`) });
      if (phone) {
        await card.evaluate((el) => el.scrollTo(0, el.scrollHeight));
        await page.screenshot({ path: join(shots, `${name}-10-full-${key}-end.png`) });
      }
    }
  }
  if (!phone && heights.size !== 1)
    fail(`${name}: turning the switch moves the card (${[...heights].join(', ')})`);
  const src = await card.getByRole('img').getAttribute('src');
  await page.goto(`${web}${src.replace('/card?', '/result?')}`);
  await page.getByRole('link', { name: 'Try it yourself' }).waitFor();
  await page.waitForFunction(() => document.querySelector('#content img')?.naturalWidth === 1200);
  await shot('11-shared');
}

/**
 * What each pick is for a fan: the vote, the striker, the match of the race, the titles guess and
 * the club by its id; C supports none of them.
 */
const FAN = {
  A: { vote: 'skill', quick: 'A', race: 23, titles: 100, club: 1 },
  B: { vote: 'luck', quick: 'C', race: 28, titles: 500, club: 22 },
  C: { vote: 'skill', quick: 'D', race: 33, titles: 900 },
};
const SIDES = {
  skill: { label: 'Skill', verdict: 'The case for skill', key: 'A' },
  luck: { label: 'Luck', verdict: 'The case for luck', key: 'B' },
};

/** Full time turned to one side: switch and story agree, and the card keeps the answers. */
async function aboutSide(card, id, choice, name, fail) {
  const { label, verdict } = SIDES[id];
  const tab = await card.getByRole('tab', { selected: true }).innerText();
  if (!tab.includes(label)) fail(`${name}: the switch is on ${tab}, not ${label}`);
  if (tab.includes('your vote') !== (id === choice.vote))
    fail(`${name}: "your vote" is on the wrong side`);
  const story = card.getByRole('tabpanel').getByTestId(`story-${SIDES[id].key}`);
  const text = await story.innerText();
  const parts = [verdict, 'Still open'];
  if (id === 'luck') parts.push('Not from ScoutLens data', '44', 'played 1,000 times');
  for (const part of parts)
    if (!text.includes(part)) fail(`${name}: ${label}'s story lacks "${part}"`);
  if (/undefined|NaN|null/.test(text)) fail(`${name}: ${label}'s story lacks figures`);
  const src = await card.getByRole('img').getAttribute('src');
  const query =
    `route=fan&pick=${SIDES[choice.vote].key}&quick=${choice.quick}&guess=30` +
    `&race=${choice.race}&titles=${choice.titles}${choice.club ? `&club=${choice.club}` : ''}`;
  if (!src.endsWith(query)) fail(`${name}: the result card does not carry the answers (${src})`);
  if (!(await card.getByRole('button', { name: 'Challenge a friend' }).count()))
    fail(`${name}: there is no friend to challenge`);
  const href = await card
    .getByRole('link', { name: 'Message me on WhatsApp' })
    .getAttribute('href');
  if (!href?.startsWith('https://wa.me/') || !decodeURIComponent(href).includes('Fan demo'))
    fail(`${name}: the WhatsApp link does not name the route`);
}

async function fanWalk(kit) {
  const { page, card, button, marked, shot, at, clear, doIt, playMove, sounds } = kit;
  const { name, phone, pick, shoot, web, fail } = kit;
  const choice = FAN[pick];
  const unskippable = async (what) => {
    if (await button('Next').count()) fail(`${name}: ${what} can be skipped unanswered`);
  };
  const fits = async (what) => {
    const over = await card.evaluate((el) => el.scrollWidth - el.clientWidth);
    if (over > 0) fail(`${name}: ${what} is ${over}px wider than its card`);
  };
  const stageShot = async (step) => {
    await fits(step);
    if (!phone) await whole(card, step, name, fail);
    await shot(step);
    if (phone && shoot) {
      await card.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      await page.screenshot({ path: join(shots, `${name}-${step}-end.png`) });
      await card.evaluate((el) => el.scrollTo(0, 0));
    }
  };
  const moving = async (step) => {
    if (shoot) await page.screenshot({ path: join(shots, `${name}-${step}.png`) });
  };
  const score = async (when) =>
    console.log(`${name}: ${when}: ${await card.getByTestId('score').innerText()}`);

  /** A goal watched as at the ground: the scoreboard has turned over, and fits its screen. */
  const matchNight = async (when) => {
    const board = page.getByTestId('matchday-board');
    console.log(`${name}: ${when}: ${await board.getByRole('status').innerText()}`);
    const off = await board.evaluate(
      (el) => el.getBoundingClientRect().right > innerWidth || el.scrollWidth > el.clientWidth,
    );
    if (off) fail(`${name}: ${when}: the scoreboard does not fit`);
    await clear('moment-pitch', when);
  };

  await page.goto(`${web}/?demo=fan`);
  await at('vote');
  await unskippable('the vote');
  // One walk a screen size has the sound on: it must load and play without a complaint.
  if (shoot) await button('Stadium sound').click();
  await stageShot('1-vote');
  await card.locator(`[data-vote="${choice.vote}"]`).click();
  await stageShot('1-voted');
  await button('Next').click();

  await at('record');
  await playMove('2-record');
  await matchNight('after the record goal');
  await shot('2-record-played');
  if (shoot && sounds.size !== 2) fail(`${name}: ${sounds.size} of 2 sounds loaded`);
  await wander(page, web, 'record', { card, button, name, phone, fail, shot });
  await at('record');
  await button('Next').click();

  await at('fastest');
  if (await page.locator('html[data-demo-matchday]').count())
    fail(`${name}: the pitch still has the screen after its stop`);
  await unskippable('the race of strikers');
  await score('before the first question');
  await stageShot('3-race-before');
  await card.locator(`[data-quick="${choice.quick}"]`).press('Enter');
  await page.waitForTimeout(700);
  await moving('3-racing');
  await page.waitForTimeout(1800);
  console.log(
    `${name}: ${(
      await card.locator('[data-quick]').evaluateAll((all) => all.map((b) => b.textContent))
    ).join('; ')}`,
  );
  console.log(`${name}: ${await card.getByRole('status').filter({ hasText: 'runs' }).innerText()}`);
  await score('after the strikers');
  await stageShot('3-race-after');
  await button('Next').click();

  await at('volley');
  await playMove('4-volley');
  const slider = card.getByRole('slider');
  await slider.waitFor();
  if (await page.locator('#content [data-demo-xg]').first().isVisible())
    fail(`${name}: the xG shows before the guess`);
  await matchNight('after the volley');
  await shot('4-volley-played');
  await slider.fill('30');
  await button('Lock it in').click();
  await card.getByTestId('odds').waitFor();
  console.log(`${name}: ${await card.getByTestId('odds').innerText()}`);
  await score('after the volley');
  await shot('4-volley-answer');
  await button('Next').click();

  await at('mahrez');
  await page.locator('.demo-label').waitFor();
  await clear('pitch-tab', 'before Pitch maps');
  await shot('5-mahrez');
  await doIt();
  await marked('pitch-maps').locator('[role="img"]').first().waitFor();
  await page.waitForTimeout(1500);
  // The map is as wide as the page and taller than the room over the card: every goal is in its
  // upper half, which is what must be clear.
  await clear('pitch-maps [role="img"]', 'the shot map', 0.9, 0.5);
  await shot('5-shot-map');
  await button('Next').click();

  await card.getByRole('heading', { name: TITLES.race, exact: true }).waitFor({ timeout: 30_000 });
  await unskippable('the title race');
  await page.waitForTimeout(2000);
  await moving('6-title-running');
  await card.getByRole('status').filter({ hasText: 'lead after match' }).waitFor();
  console.log(
    `${name}: ${await card.getByRole('status').filter({ hasText: 'lead after' }).innerText()}`,
  );
  await unskippable('the title race, stopped');
  await stageShot('6-title-halfway');
  await card.locator(`[data-race="${choice.race}"]`).press('Enter');
  await page.locator('.demo-race[data-flash]').waitFor();
  await page.waitForTimeout(400);
  await moving('6-title-flash');
  const verdict = card.getByRole('status').filter({ hasText: 'top for good' });
  await verdict.waitFor({ timeout: 20_000 });
  console.log(`${name}: ${await verdict.innerText()}`);
  console.log(
    `${name}: ${(
      await card
        .getByTestId('race-lane')
        .evaluateAll((all) => all.map((lane) => lane.getAttribute('aria-label')))
    ).join('; ')}`,
  );
  await score('after the title race');
  await stageShot('6-title-end');
  await button('Next').click();

  await at('season-ask');
  await shot('7-ask');
  await card.locator('[data-ask]').click();
  await card.getByTestId('demo-answer').waitFor({ timeout: 30_000 });
  await still(page);
  console.log(`${name}: ${(await card.getByTestId('demo-answer').innerText()).split('\n')[0]}`);
  await shot('7-answer');
  await button('Next').click();

  await at('seasons');
  await unskippable('the thousand seasons');
  await card.getByRole('slider').fill(String(choice.titles));
  await stageShot('8-seasons-before');
  await card.locator('[data-play]').click();
  await page.waitForTimeout(2500);
  await moving('8-seasons-filling');
  await button('Next').waitFor({ timeout: 20_000 });
  await still(page);
  const most = await card
    .getByTestId('seasons-club')
    .evaluateAll((all) => all.map((row) => row.textContent));
  console.log(`${name}: ${most.join('; ')}`);
  console.log(
    `${name}: ${await card.getByRole('status').filter({ hasText: 'In this run' }).innerText()}`,
  );
  await score('after the thousand seasons');
  await stageShot('8-seasons-after');
  if (shoot) {
    await card.locator('[data-play]').click();
    const again = card.getByRole('status').filter({ hasText: 'keeps the first' });
    await again.waitFor({ timeout: 20_000 });
    console.log(`${name}: ${await again.innerText()}`);
  }
  await button('Next').click();

  await at('club');
  await unskippable('the club');
  await stageShot('9-clubs');
  if (!choice.club) await card.locator('[data-skip]').click();
  else {
    if (phone) await card.locator('[data-club-select]').selectOption(String(choice.club));
    else await card.locator(`[data-club="${choice.club}"]`).click();
    const turned = card.getByTestId('club-card');
    await turned.waitFor({ timeout: 30_000 });
    await still(page);
    console.log(`${name}: ${(await turned.innerText()).replaceAll('\n', ' | ')}`);
    await stageShot('9-club');
    if (shoot) {
      await turned.getByRole('button', { name: 'Watch the goal' }).click();
      await page.locator('[data-demo-pill]').waitFor();
      await marked('moment-pitch').waitFor({ timeout: 30_000 });
      await shot('9-club-goal');
      await page.getByRole('button', { name: /Back to the demo/ }).click();
      await turned.waitFor({ timeout: 30_000 });
    }
    await button('Next').click();
  }

  await at('champions');
  const total = await card.getByTestId('final-score').innerText();
  console.log(`${name}: ${total.replaceAll('\n', ' ')}`);
  const heights = new Set();
  const other = choice.vote === 'skill' ? 'luck' : 'skill';
  // The voted side last, so what is left is what was voted.
  for (const id of [other, choice.vote]) {
    await card.getByRole('tab', { name: new RegExp(SIDES[id].label) }).click();
    await card.getByRole('img').scrollIntoViewIfNeeded();
    await loaded(page);
    await card.evaluate((el) => el.scrollTo(0, 0));
    await still(page);
    await aboutSide(card, id, choice, name, fail);
    await fits(`full time about ${id}`);
    const [hidden, height] = await card.evaluate((el) => [
      el.scrollHeight - el.clientHeight,
      el.scrollHeight,
    ]);
    heights.add(height);
    if (!phone && hidden > 0) fail(`${name}: full time about ${id} scrolls by ${hidden}px`);
    if (shoot) {
      await page.screenshot({ path: join(shots, `${name}-10-full-${id}.png`) });
      if (phone) {
        await card.evaluate((el) => el.scrollTo(0, el.scrollHeight));
        await page.screenshot({ path: join(shots, `${name}-10-full-${id}-end.png`) });
      }
    }
  }
  if (!phone && heights.size !== 1)
    fail(`${name}: turning the switch moves the card (${[...heights].join(', ')})`);
  const src = await card.getByRole('img').getAttribute('src');
  await page.goto(`${web}${src.replace('/card?', '/result?')}`);
  await page.getByRole('link', { name: 'Try it yourself' }).waitFor();
  await page.waitForFunction(() => document.querySelector('#content img')?.naturalWidth === 1200);
  const heading = await page.locator('#content h1').innerText();
  // The server works the score out again from the answers: it must come to the same.
  if (!heading.includes(total.match(/\d+ out of 10/)[0]))
    fail(`${name}: the shared page says "${heading}", full time said "${total.split('\n')[0]}"`);
  await shot('11-shared');
}

/** The opening card, which an automated browser is only shown when the address asks. */
async function question(browser, web, size, theme, fail) {
  const context = await browser.newContext({ viewport: size });
  await context.addInitScript((value) => {
    window.localStorage.setItem('scoutlens-theme', value);
  }, theme);
  const page = await context.newPage();
  await page.goto(`${web}/?ask=1&nosplash`);
  const dialog = page.getByRole('dialog');
  await dialog.waitFor({ timeout: 30_000 });
  await page.waitForTimeout(2500);
  const name =
    size.width >= 640 ? size.width : size.width === PHONE.width ? 'phone' : `phone${size.width}`;
  const jobs = await dialog.getByRole('button', { name: /^(Scout|Analyst|Fan)/ }).count();
  if (jobs !== ROUTES.length) fail(`${name}: the opening card offers ${jobs} jobs`);
  await page.screenshot({ path: join(shots, `${name}-${theme}-0-question.png`) });
  if (size.width < 640) {
    await dialog.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.screenshot({ path: join(shots, `${name}-${theme}-0-question-end.png`) });
  }
  if (size.width >= 640) {
    const hidden = await dialog.evaluate((el) => el.scrollHeight - el.clientHeight);
    if (hidden > 0) fail(`${name}: the opening card scrolls by ${hidden}px`);
  }
  await context.close();
}

/** A visitor's first load: the pitch plays, the card follows, and saying no plays it again. */
async function firstVisit(browser, web, fail) {
  const context = await browser.newContext({ viewport: desktop(1366), colorScheme: 'dark' });
  await context.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
  });
  const page = await context.newPage();
  await page.goto(`${web}/?nosplash`);
  const started = Date.now();
  await page.waitForTimeout(2000);
  if (await page.getByRole('dialog').count()) fail('first visit: the card opens over the season');
  await page.screenshot({ path: join(shots, '1366-dark-0-kane-fast.png') });
  await page.getByRole('dialog').waitFor({ timeout: 15_000 });
  console.log(`first visit: the card opened after ${Date.now() - started}ms`);
  await page.getByRole('button', { name: 'No thanks, I’ll look around myself' }).click();
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(shots, '1366-dark-0-kane-again.png') });
  await context.close();
}

const failures = [];
const fail = (message) => failures.push(message);
mkdirSync(shots, { recursive: true });
try {
  await withServers(
    async ({ web }) => {
      const browser = await chromium.launch();
      try {
        for (const size of [desktop(1366), PHONE, SMALL_PHONE])
          for (const theme of ['dark', 'light']) await question(browser, web, size, theme, fail);
        await firstVisit(browser, web, fail);
        const only = process.env.DEMO_WALKS;
        const walks = only ? WALKS.slice(0, Number(only)) : WALKS;
        for (const route of routes) {
          const steps = { scout: scoutWalk, analyst: analystWalk, fan: fanWalk }[route];
          const one = async (walk) => attempt(await open(browser, web, route, walk, fail), steps);
          // Three at a time: the walks share nothing but the servers.
          for (let i = 0; i < walks.length; i += 3)
            await Promise.all(walks.slice(i, i + 3).map(one));
        }
      } finally {
        await browser.close();
      }
    },
    { apiEnv },
  );
} finally {
  trap.close();
}
if (calls.length > 0) fail(`${calls.length} calls reached an AI provider: ${calls.join(' ')}`);
if (failures.length > 0) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`The demo walks through with every pick: ${routes.join(', ')}.`);
