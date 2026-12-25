/**
 * The full pass over every main screen: phone and tablet widths in both themes, reduced motion,
 * and the keyboard. Contrast and roles are in a11y.spec.ts, empty scroll height in layout.spec.ts.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { CASE_STUDY_PATH } from '../lib/repo-url';
import { hydrated } from './hydration';

interface Screen {
  name: string;
  path: string;
  /** The thing a visitor came to the screen to use. */
  primary: (page: Page) => Locator;
}

/** The fixture's own links, so no id is written down here. */
async function screens(page: Page): Promise<Screen[]> {
  const href = async (path: string, testId: string, nth = 0) => {
    await page.goto(path);
    const link = page.getByTestId(testId).nth(nth).getByRole('link').first();
    return (await link.getAttribute('href')) ?? '';
  };
  const player = await href('/?minMinutes=0', 'player-row');
  const other = await href('/?minMinutes=0', 'player-row', 1);
  const team = await href('/teams', 'team-row');
  const match = await href('/matches', 'match-row');
  const id = (url: string) => /\/players\/(\d+)/.exec(url)?.[1] ?? '';
  // One player on the shortlist, so the board and the squad lab tray are not empty.
  await page.goto(other);
  const add = page.getByRole('button', { name: /^Add to shortlist/ }).first();
  await (await hydrated(add)).click();
  await expect(page.getByRole('link', { name: 'On your shortlist' }).first()).toBeVisible();

  return [
    {
      name: 'home',
      path: '/?minMinutes=0',
      primary: (p) => p.getByTestId('player-row').first().getByRole('link').first(),
    },
    {
      name: 'player',
      path: player,
      primary: (p) => p.getByRole('button', { name: /^Add to shortlist/ }).first(),
    },
    {
      name: 'similar',
      path: `${player.split('?')[0]}/similar`,
      primary: (p) => p.getByRole('heading', { level: 1 }),
    },
    {
      name: 'compare',
      path: `/compare?ids=${id(player)},${id(other)}`,
      primary: (p) => p.getByTestId('card-metric_table'),
    },
    {
      name: 'teams',
      path: '/teams',
      primary: (p) => p.getByTestId('team-row').first().getByRole('link'),
    },
    { name: 'team', path: team, primary: (p) => p.getByRole('link', { name: 'Insights' }) },
    {
      name: 'matches',
      path: '/matches',
      primary: (p) => p.getByTestId('match-row').first().getByRole('link'),
    },
    {
      name: 'replay',
      path: match,
      primary: (p) => p.getByRole('button', { name: 'Watch the full match' }),
    },
    {
      name: 'squad lab',
      path: '/squad-lab?team=901',
      primary: (p) => p.getByLabel(/^Assign .* to slot$/),
    },
    {
      name: 'shortlist',
      path: '/shortlist',
      primary: (p) => p.getByRole('button', { name: /^Edit / }),
    },
    {
      name: 'how it works',
      path: '/how-it-works',
      primary: (p) => p.getByRole('heading', { level: 1 }),
    },
    {
      name: 'case study',
      path: CASE_STUDY_PATH,
      primary: (p) => p.locator('#content [data-part="pick"] button').first(),
    },
    {
      name: '404',
      path: '/no-such-page',
      primary: (p) => p.getByRole('link', { name: 'Back to player search' }),
    },
  ];
}

/** Opens a screen and waits until its main control is on screen, live, and the data is in. */
async function open(page: Page, screen: Screen) {
  await page.goto(screen.path);
  const primary = screen.primary(page);
  await expect(primary).toBeVisible();
  await hydrated(primary);
  await page.waitForLoadState('networkidle');
  return primary;
}

for (const width of [375, 768]) {
  for (const theme of ['dark', 'light'] as const) {
    test(`every screen fits ${width}px in the ${theme} theme, with a quiet console`, async ({
      page,
    }) => {
      test.slow();
      await page.setViewportSize({ width, height: 812 });
      await page.addInitScript((t) => localStorage.setItem('scoutlens-theme', t), theme);
      const errors: string[] = [];
      page.on('console', (message) => {
        // The 404 screen's own response is logged by the browser as a failed load.
        if (message.type() !== 'error' || message.text().includes('status of 404')) return;
        // /ai/narrate has its own per-IP limit, which all the parallel workers share. A throttled
        // card keeps its computed insight, so only that request's 429 is expected here.
        const throttled =
          message.text().includes('status of 429') &&
          message.location().url.endsWith('/api/ai/narrate');
        if (!throttled) errors.push(`${page.url()}: ${message.text()}`);
      });
      page.on('pageerror', (error) => errors.push(`${page.url()}: ${error.message}`));

      for (const screen of await screens(page)) {
        const primary = await open(page, screen);
        await primary.scrollIntoViewIfNeeded();
        await expect(primary, screen.name).toBeInViewport();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `${screen.name} scrolls sideways`).toBeLessThanOrEqual(0);
        await expect(page.locator('html')).toHaveClass(
          theme === 'dark' ? /(^| )dark( |$)/ : /^((?!\bdark\b).)*$/,
        );
      }
      expect(errors).toEqual([]);
    });
  }
}

test('with reduced motion every screen is complete and still', async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const screen of await screens(page)) {
    await open(page, screen);
    await expect
      .poll(
        () =>
          page.evaluate(
            () => document.getAnimations().filter((a) => a.playState === 'running').length,
          ),
        { message: `${screen.name} is still moving` },
      )
      .toBe(0);
    // Without scrolling: nothing is left waiting to be revealed.
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              [...document.querySelectorAll('[data-reveal]')].filter(
                (el) => getComputedStyle(el).opacity !== '1',
              ).length,
          ),
        { message: `${screen.name} has hidden content` },
      )
      .toBe(0);
  }
});

/** Presses Tab (or Shift+Tab) until `target` has focus, and checks that the focus can be seen. */
async function tabTo(page: Page, target: Locator, key: 'Tab' | 'Shift+Tab' = 'Tab') {
  await hydrated(target);
  const focused = () => target.evaluate((el) => el === document.activeElement);
  for (let i = 0; i < 120 && !(await focused()); i += 1) await page.keyboard.press(key);
  await expect(target).toBeFocused();
  const visible = await target.evaluate((el) => {
    const style = getComputedStyle(el);
    return (
      (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) ||
      style.boxShadow !== 'none'
    );
  });
  expect(visible, 'focus has no visible style').toBe(true);
}

const firstPlayer = async (page: Page) => {
  await page.goto('/?minMinutes=0');
  await page.getByTestId('player-row').first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/players\/\d+/);
};

const storedEntry = (page: Page) =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('scoutlens.shortlist.v1') ?? '{}').entries[0] as {
        player_id: number;
        comp_season: string;
        name: string;
        team_name: string;
      },
  );

test.describe('Keyboard only', () => {
  test('adds to the shortlist and places the player in the squad lab', async ({ page }) => {
    await firstPlayer(page);
    await tabTo(page, page.getByRole('button', { name: /^Add to shortlist/ }).first());
    await page.keyboard.press('Enter');
    await expect(page.getByRole('link', { name: 'On your shortlist' }).first()).toBeFocused();

    const entry = await storedEntry(page);
    // A team other than the player's own, so he can come in.
    const team = entry.team_name.includes('Alpha') ? 902 : 901;
    await page.goto(`/squad-lab?team=${team}`);
    await expect(page.locator('#content').getByTestId('slot-GK1')).toBeVisible();
    await tabTo(page, page.getByTestId('tray-drag-handle').first());
    const select = page.getByLabel(`Assign ${entry.name} to slot`);
    await tabTo(page, select);
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-testid^="incoming-"]')).toContainText(entry.name);
    await expect(select).toBeFocused();
  });

  test('keeps focus on a player added to the shortlist from a scenario link', async ({ page }) => {
    await firstPlayer(page);
    await page
      .getByRole('button', { name: /^Add to shortlist/ })
      .first()
      .click();
    const entry = await storedEntry(page);
    const team = entry.team_name.includes('Alpha') ? 902 : 901;
    await page.evaluate(() => localStorage.removeItem('scoutlens.shortlist.v1'));
    await page.goto(`/squad-lab?team=${team}&a=ST1.${entry.player_id}.${entry.comp_season}`);
    await tabTo(page, page.getByRole('button', { name: `Add ${entry.name} to shortlist` }));
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('tray-from-link')).toHaveCount(0);
    await expect(page.getByLabel(`Assign ${entry.name} to slot`)).toBeFocused();
  });

  test('keeps focus on the picked row after adding from the results', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    const box = page.getByTestId('player-row').first().getByRole('checkbox');
    await hydrated(box);
    await box.focus();
    await page.keyboard.press('Space');
    // The selection bar sits above the table.
    const bulk = page.getByRole('button', { name: 'Add to shortlist', exact: true });
    await tabTo(page, bulk, 'Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(box).toBeFocused();
  });

  for (const [layout, width] of [
    ['docked panel', 1440],
    ['bottom sheet', 375],
  ] as const) {
    test(`opens and closes the chat ${layout}, and focus comes back`, async ({ page }) => {
      await page.setViewportSize({ width, height: 812 });
      await page.goto('/teams');
      const opener = page.getByRole('button', { name: 'Ask Scout Desk' });
      await tabTo(page, opener);
      await page.keyboard.press('Enter');
      const question = page.getByLabel('Your question');
      await expect(question).toBeFocused();

      await question.fill('Who are the best strikers?');
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('chat-answer')).toBeVisible();
      const fresh = page.getByRole('button', { name: 'New chat' });
      await fresh.focus();
      await page.keyboard.press('Enter');
      await expect(question).toBeFocused();

      await page.keyboard.press('Escape');
      await expect(question).toHaveCount(0);
      await expect(opener).toBeFocused();
    });
  }
});
