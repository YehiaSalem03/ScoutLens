import { expect, test, type Page } from '@playwright/test';
import { CASE_STUDY_PATH } from '../lib/repo-url';
import { hydrated } from './hydration';

test.describe('Home', () => {
  test('sends the headline in the first HTML, not behind a skeleton', async ({ request }) => {
    const html = await (await request.get('/?minMinutes=0')).text();
    const headline = html.indexOf('id="home-finding"');
    expect(headline).toBeGreaterThan(-1);
    // React streams late content in hidden blocks (`<div hidden id="S:0">`) and swaps it in with a
    // script. A loading.tsx on this route would put the headline in one, and in a later paint.
    expect(html.slice(0, headline)).not.toMatch(/<div hidden[^>]* id="S:/);
  });

  test('follows the hero with the case study, ahead of the rest', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    const band = page.locator('#content').getByTestId('home-case-study');
    await expect(band.getByRole('heading', { level: 2 })).toContainText(
      'that goals and assists walked right past.',
    );
    const found = band.getByRole('list', { name: /^Found by ScoutLens/ });
    await expect(found.getByRole('listitem').first()).toBeVisible();
    await expect(band.getByRole('link', { name: 'Read the case study' })).toHaveAttribute(
      'href',
      CASE_STUDY_PATH,
    );
    const top = async (testId: ReturnType<Page['locator']>) => (await testId.boundingBox())!.y;
    const next = page.getByRole('heading', { name: 'Start here' });
    expect(await top(page.getByTestId('hero-pitch'))).toBeLessThan(await top(band));
    expect(await top(band)).toBeLessThan(await top(next));
  });

  test('compresses the page and its scripts', async ({ page }) => {
    const plain: string[] = [];
    let seen = 0;
    page.on('response', (r) => {
      if (!['document', 'script'].includes(r.request().resourceType())) return;
      seen += 1;
      const headers = r.headers();
      // Next leaves answers under 1 KB alone, and those do state their length.
      const tiny = Number(headers['content-length'] ?? Infinity) < 1024;
      if (headers['content-encoding'] !== 'gzip' && !tiny) plain.push(new URL(r.url()).pathname);
    });
    await page.goto('/?minMinutes=0', { waitUntil: 'load' });
    expect(seen).toBeGreaterThan(5);
    expect(plain).toEqual([]);
  });

  test('renders page 1 from the server with the attribution footer', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    await expect(page.getByRole('heading', { name: 'Find your next signing' })).toBeVisible();
    await expect(page.getByTestId('player-row').first()).toBeVisible();
    await expect(page.getByRole('img', { name: 'StatsBomb' })).toBeVisible();
  });

  test('opens on the league story with a way into compare, a replay and a question', async ({
    page,
  }) => {
    await page.goto('/?minMinutes=0');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      /beat their chances|read like a scout/,
    );
    const start = page.getByRole('region', { name: 'Start here' });
    await expect(start.getByRole('button', { name: 'Show the answer' })).toBeVisible();
    // The path is an ordered list a first visit can follow, ending on the question.
    const steps = start.locator('ol > li');
    await expect(steps.last()).toContainText('Ask a question');
    await expect(steps.first()).toContainText('1');
    // The search sits below the board and is unchanged.
    await expect(page.getByRole('searchbox', { name: 'Search players' })).toBeVisible();
  });

  test('says why Compare is disabled in text, not only in a tooltip', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    await page.getByTestId('player-row').first().getByRole('checkbox').check();
    const button = page.getByRole('button', { name: 'Compare selected' });
    await expect(button).toBeDisabled();
    await expect(page.getByText('Select 2 or 3 players to compare')).toBeVisible();
  });

  test('search narrows the list and a row click opens the profile route', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    const rows = page.getByTestId('player-row');
    await expect(rows.first()).toBeVisible();
    const firstName = (await rows.first().getByRole('link').first().innerText()).trim();
    const surname = firstName.split(/\s+/).at(-1) ?? firstName;

    await page.getByRole('searchbox', { name: 'Search players' }).fill(surname);
    await expect(page).toHaveURL(new RegExp(`q=${encodeURIComponent(surname)}`));
    await expect(rows.first()).toContainText(surname);

    await rows.first().click();
    await expect(page).toHaveURL(/\/players\/\d+/);
  });

  test('ranks a metric by total or per 90 and keeps the sort row first', async ({ page }) => {
    await page.goto('/?minMinutes=0&sort=assists&view=detailed');
    const rows = page.getByTestId('player-row');
    await expect(rows.first()).toBeVisible();
    await expect(rows.first().getByText('Sorted by')).toHaveCount(1);
    const group = page.getByRole('group', { name: 'Rank by' });
    await expect(group.getByRole('button', { name: 'Total', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await group.getByRole('button', { name: 'Per 90', exact: true }).click();
    await expect(page).toHaveURL(/basis=per90/);
    await expect(rows.first().getByText('Sorted by')).toHaveCount(1);
  });

  test('opens on the compact table, names the sorted metric in the header, and switches views', async ({
    page,
  }) => {
    await page.goto('/?minMinutes=0&sort=assists');
    const rows = page.getByTestId('player-row');
    await expect(rows.first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Compact' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('columnheader', { name: /Assists/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    await expect(rows.first().getByText('Sorted by')).toHaveCount(0);
    // A row is about 44px tall: two short lines, not the stack of metric bars.
    const box = await rows.first().boundingBox();
    expect(box?.height ?? 999).toBeLessThan(60);

    await page.getByRole('button', { name: 'Detailed' }).click();
    await expect(page).toHaveURL(/view=detailed/);
    await expect(rows.first().getByText('Sorted by')).toHaveCount(1);
    await page.getByRole('button', { name: 'Compact' }).click();
    await expect(page).not.toHaveURL(/view=/);
  });

  test('shows the hero, position chips and bulk actions on selected rows', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Find your next signing' }),
    ).toBeVisible();
    await expect(page.getByTestId('home-stats')).toContainText('Players');
    const chips = page.getByRole('group', { name: 'Position' });
    await expect(chips.getByRole('button', { name: 'All positions' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    const rows = page.getByTestId('player-row');
    await expect(rows.nth(1)).toBeVisible();
    await rows.nth(0).getByRole('checkbox').check();
    const bar = page.getByRole('region', { name: '1 selected' });
    await expect(bar.getByRole('button', { name: 'Compare selected' })).toBeDisabled();
    await rows.nth(1).getByRole('checkbox').check();
    await page
      .getByRole('region', { name: '2 selected' })
      .getByRole('link', { name: 'Compare selected' })
      .click();
    await expect(page).toHaveURL(/\/compare\?ids=\d+(,|%2C)\d+/);
    await expect(page.getByTestId('compare-chip')).toHaveCount(2);
  });

  test('bulk add puts the selected players on the shortlist', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    const rows = page.getByTestId('player-row');
    await expect(rows.first()).toBeVisible();
    const name = (await rows.first().getByRole('link').first().innerText()).trim();
    await (await hydrated(rows.first().getByRole('checkbox'))).check();
    await page.getByRole('button', { name: 'Add to shortlist' }).click();
    await page.getByRole('link', { name: 'Shortlist', exact: true }).first().click();
    await expect(page.getByTestId('column-watching').getByText(name)).toBeVisible();
  });

  test('offers the 6 or 8 filter only for midfielders, by keyboard, on a phone', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/?minMinutes=0');
    const roles = page.getByRole('group', { name: 'Midfield role' });
    await expect(roles).toHaveCount(0);
    const chip = page
      .getByRole('group', { name: 'Position' })
      .getByRole('button', { name: 'Midfielder' });
    await (await hydrated(chip)).click();
    const six = roles.getByRole('button', { name: 'Holding midfielder (6)' });
    await six.focus();
    await page.keyboard.press('Enter');
    await expect(six).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/midfield=six/);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('a profile fills in the position and the editable criteria chips', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    await page.getByRole('button', { name: /Poacher/ }).click();
    await expect(page).toHaveURL(/pos=ST/);
    await expect(page).toHaveURL(/weights=np_goals:3/);
    await expect(page).toHaveURL(/profile=poacher/);
    const chips = page.getByRole('region', { name: 'Search criteria' });
    await expect(
      chips.getByRole('button', { name: 'Raise the weight of Non-penalty goals' }),
    ).toBeDisabled();
    await chips.getByRole('button', { name: 'Lower the weight of Non-penalty goals' }).click();
    await expect(page).toHaveURL(/weights=np_goals:2/);
    await chips.getByRole('button', { name: 'How this type is built' }).click();
    await expect(chips.getByText(/A poacher lives in the penalty area/)).toBeVisible();
    // Changing the position drops the criteria, which only make sense within one position.
    await page
      .getByRole('group', { name: 'Position' })
      .getByRole('button', { name: 'Midfielder' })
      .click();
    await expect(page.getByRole('region', { name: 'Search criteria' })).toHaveCount(0);
    await expect(page).not.toHaveURL(/weights=/);
  });

  test('a scored search says who it left out, and the fixture players have no percentiles yet', async ({
    page,
  }) => {
    await page.goto('/?pos=ST&weights=np_goals:3,npxg:2&minMinutes=0');
    await expect(page.getByTestId('criteria-excluded')).toContainText('left out');
    await expect(page.getByRole('status')).toContainText('match these filters');
  });

  test('describing a player turns the sentence into filters and chips, not into the URL', async ({
    page,
  }) => {
    await page.goto('/?minMinutes=0');
    await page
      .getByRole('group', { name: 'Search by' })
      .getByRole('button', { name: 'Describe' })
      .click();
    await page
      .getByRole('textbox', { name: 'Describe the player you want' })
      .fill('poacher under 24');
    await page.getByRole('button', { name: 'Find players' }).click();
    // The fixture run has AI off, so the rules read it; with a key set, a model does. Both say which.
    await expect(page.getByTestId('describe-result')).toContainText(
      /Read by AI|Matched without AI/,
    );
    await expect(page).toHaveURL(/pos=ST/);
    await expect(page).toHaveURL(/ageMax=23/);
    await expect(page).toHaveURL(/profile=poacher/);
    await expect(page).not.toHaveURL(/poacher%20under|poacher\+under/);
    const chips = page.getByRole('region', { name: 'Search criteria' });
    await expect(
      chips.getByRole('button', { name: 'Lower the weight of Non-penalty goals' }),
    ).toBeVisible();
  });

  test('a description with words the data cannot answer lists them', async ({ page }) => {
    await page.goto('/?minMinutes=0');
    await page
      .getByRole('group', { name: 'Search by' })
      .getByRole('button', { name: 'Describe' })
      .click();
    await page
      .getByRole('textbox', { name: 'Describe the player you want' })
      .fill('left-footed centre-back');
    await page.getByRole('button', { name: 'Find players' }).click();
    await expect(page.getByTestId('describe-unsupported')).toContainText(
      /Not in this data: .*left/i,
    );
    await expect(page).toHaveURL(/pos=CB/);
  });

  test('a fee question is refused and the filters stay as they were', async ({ page }) => {
    await page.goto('/?pos=ST&minMinutes=0');
    await page
      .getByRole('group', { name: 'Search by' })
      .getByRole('button', { name: 'Describe' })
      .click();
    await page
      .getByRole('textbox', { name: 'Describe the player you want' })
      .fill('striker with a low transfer fee');
    await page.getByRole('button', { name: 'Find players' }).click();
    await expect(page.getByText('ScoutLens cannot search for that')).toBeVisible();
    await expect(page).toHaveURL(/pos=ST/);
  });

  test('an impossible filter explains itself', async ({ page }) => {
    await page.goto('/?q=zzzzzzzz');
    await expect(page.getByRole('status')).toContainText('match these filters');
  });

  test.describe('live tactics board hero', () => {
    // The synthetic fixture has no player with 900 minutes, so home has no top scorer to draw: the
    // hero is then a lit, decorative pitch. The data-driven checks run wherever the board is live
    // (data-hero="live") and are skipped, not faked, on the fixture.
    const heroPitch = (page: Page) => page.getByTestId('hero-pitch');
    const noSideScroll = (page: Page) =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );

    test('is a lit decorative pitch when there is no shot data, with no sideways scroll', async ({
      page,
    }) => {
      await page.goto('/?minMinutes=0');
      const pitch = heroPitch(page);
      test.skip((await pitch.getAttribute('data-hero')) === 'live', 'the board is live here');
      await expect(pitch.locator('svg[aria-hidden="true"]').first()).toBeAttached();
      await expect(pitch.getByRole('img')).toHaveCount(0);
      await expect(page.getByTestId('home-stats').locator('dt')).toHaveCount(3);
      await expect(page.getByText('StatsBomb open data, Synthetic League 2099/00')).toBeVisible();
      expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
    });

    test('keeps the headline a whole sentence for assistive tech', async ({ page }) => {
      await page.goto('/?minMinutes=0');
      await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(
        /beat their chances by \d+\.\d points$/,
      );
    });

    test('labels every rolling count with its exact value, not just "image"', async ({ page }) => {
      await page.goto('/?minMinutes=0');
      await page.getByTestId('home-stats').scrollIntoViewIfNeeded();
      const counts = page.locator('number-flow-react');
      // Counts roll in once they are on screen, so wait for the rolling elements to exist.
      await expect.poll(() => counts.count()).toBeGreaterThanOrEqual(3);
      for (const count of await counts.all()) {
        // The label is the final value from the first frame, whatever the digits are painting.
        await expect(count).toHaveAttribute('aria-label', /^[+\-~]?\d[\d,.]*/);
      }
    });

    test('draws the shot map, labelled with its counts', async ({ page }) => {
      await page.goto('/?minMinutes=0');
      const pitch = heroPitch(page);
      test.skip(
        (await pitch.getAttribute('data-hero')) !== 'live',
        'no shot data in this database',
      );
      await expect(
        pitch.getByRole('img', { name: /^Shot map: \d+ non-penalty shots?, \d+ goals?$/ }),
      ).toBeVisible();
    });

    test.describe('with reduced motion', () => {
      test.use({ reducedMotion: 'reduce' });

      test('has every shot and goal at once', async ({ page }) => {
        await page.goto('/?minMinutes=0');
        const pitch = heroPitch(page);
        test.skip(
          (await pitch.getAttribute('data-hero')) !== 'live',
          'no shot data in this database',
        );
        const map = pitch.getByRole('img', { name: /^Shot map:/ });
        await expect(map).toBeVisible();
        const label = (await map.getAttribute('aria-label')) ?? '';
        const [, shots, goals] = /(\d+) non-penalty shots?, (\d+) goals?/.exec(label) ?? [];
        expect(Number(shots)).toBeGreaterThan(0);
        // Immediately, with no timeline to wait on.
        expect(await map.locator('#marks circle[r]').count()).toBeGreaterThanOrEqual(Number(shots));
        await expect(page.getByTestId('hero-goal')).toHaveCount(Number(goals));
      });

      test('opens a goal card on focus and goes on to how it was scored', async ({ page }) => {
        await page.goto('/?minMinutes=0');
        test.skip(
          (await heroPitch(page).getAttribute('data-hero')) !== 'live',
          'no shot data in this database',
        );
        const goals = page.getByTestId('hero-goal');
        await expect(heroPitch(page).getByRole('img', { name: /^Shot map:/ })).toBeVisible();
        test.skip((await goals.count()) === 0, 'the top scorer has no non-penalty goals here');
        await expect(goals.first()).toHaveAccessibleName(
          /^Goal, (first|\d+(st|nd|rd|th)) minute, xG [\d.]+/,
        );
        await goals.first().focus();
        const card = page.getByTestId('goal-card');
        await expect(card).toBeVisible();
        await expect(card).toContainText(/(first|\d+(st|nd|rd|th)) minute · xG/);
        if ((await card.getByText(/^Gameweek \d+/).count()) === 0) {
          // A goal whose match is not in the list shows the chance only, never a guess.
          await expect(card.getByText(/^vs /)).toHaveCount(0);
          return;
        }
        await expect(card.getByText(/^vs .+/)).toBeVisible();
        await card.getByRole('button', { name: 'Watch the goal' }).click();
        await card.getByRole('link', { name: 'See how it was scored' }).click();
        await expect(page).toHaveURL(/\/matches\/\d+\/replay\?moment=\d+/);
        await expect(page.getByTestId('moment-story')).toContainText('GOAL');
      });
    });

    test('fits a phone: the pitch under the headline, three counts in a row, no sideways scroll', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto('/?minMinutes=0');
      const box = await heroPitch(page).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThan(300);
      const head = await page.getByRole('heading', { level: 1 }).boundingBox();
      expect(box?.y ?? 0).toBeGreaterThan(head?.y ?? 0);
      expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
      const tops = await page
        .getByTestId('home-stats')
        .locator('dt')
        .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
      expect(tops).toHaveLength(3);
      expect(new Set(tops).size).toBe(1);
    });
  });
});
