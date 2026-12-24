import { expect, test, type Page } from '@playwright/test';

/**
 * A part of the page's main content. While a page streams in, React holds a second, hidden copy of
 * it outside `#content`, and a lookup by test id alone fails if it lands in that moment.
 */
const part = (page: Page, id: string) => page.locator('#content').getByTestId(id);

/** No two visible name labels share any of the screen. */
async function expectNamesApart(page: Page, selector: string) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator(selector).first()).toBeVisible();
  const { count, clashes } = await page.locator(selector).evaluateAll((labels) => {
    const boxes = labels
      .map((l) => ({ name: (l as HTMLElement).innerText, box: l.getBoundingClientRect() }))
      .filter((l) => l.box.width > 0);
    const clashes = boxes.flatMap((a, i) =>
      boxes
        .slice(i + 1)
        .filter(
          (b) =>
            a.box.left < b.box.right &&
            b.box.left < a.box.right &&
            a.box.top < b.box.bottom &&
            b.box.top < a.box.bottom,
        )
        .map((b) => `${a.name} / ${b.name}`),
    );
    return { count: boxes.length, clashes };
  });
  expect(count).toBeGreaterThanOrEqual(6);
  expect(clashes).toEqual([]);
}

/** Adds the first search result to the shortlist (fixture data) and returns its name. */
async function addFirstPlayer(page: Page): Promise<string> {
  await page.goto('/?minMinutes=0');
  const rows = part(page, 'player-row');
  await expect(rows.first()).toBeVisible();
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/players\/\d+/);
  const name = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
  await page
    .getByRole('button', { name: /^Add to shortlist/ })
    .first()
    .click();
  await expect(page.getByRole('link', { name: 'On your shortlist' }).first()).toBeVisible();
  return name;
}

/** The fixture DB has no per-90 figures (minutes under the bar), so the estimate itself is mocked. */
const RESULT = {
  available: true,
  reason: null,
  current: { xg_for_per_match: 1.6 },
  projected: { xg_for_per_match: 1.8 },
  delta: {
    xg_for_per_match: 0.2,
    season_goals: 7,
    xg_against: {
      available: false,
      reason:
        'Not estimated: event data cannot attribute chances conceded to an individual defender.',
    },
  },
  range: {
    xg_for_per_match_low: 0,
    xg_for_per_match_high: 0.3,
    season_goals_low: 1.5,
    season_goals_high: 12,
    method: 'One standard error either side.',
  },
  range_reason: null,
  outgoing: { player_id: 1, name: 'Out', comp_season: '9001_1', contribution_per90: 0.4 },
  incoming: { player_id: 2, name: 'In', comp_season: '9001_1', contribution_per90: 0.7 },
  matches: 2,
  assumptions: ['Contribution = non-penalty goals + expected assists (xA), per 90 minutes.'],
  caveat: 'An estimate from last-season rates, not a forecast.',
  badge: 'Estimate',
};

test.describe('Squad lab', () => {
  test('asks for a team first, then shows the formation for the chosen team', async ({ page }) => {
    await page.goto('/squad-lab');
    await expect(page.getByText('Choose a team to start')).toBeVisible();
    await page.getByLabel('Team', { exact: true }).selectOption({ label: 'Synthetic FC Alpha' });
    await expect(page).toHaveURL(/team=901/);
    await expect(page.getByText('Formation 4-3-3').first()).toBeVisible();
    await expect(part(page, 'slot-GK1')).toBeVisible();
    // Fixture A has one competition: nothing to adjust between, so the slider is not offered.
    await expect(part(page, 'adjustment-control')).toHaveCount(0);
    await expect(page.getByText('Your shortlist is empty')).toBeVisible();
  });

  test('assigning a shortlisted player to a slot produces the estimate', async ({ page }) => {
    const name = await addFirstPlayer(page);
    let requestBody: Record<string, unknown> | null = null;
    await page.route('**/api/squad-lab/whatif', async (route) => {
      requestBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({ json: RESULT });
    });

    // A player already at the team cannot come in, so open the other team's lab.
    const teamName = await page.evaluate(
      () => JSON.parse(localStorage.getItem('scoutlens.shortlist.v1') ?? '{}').entries[0].team_name,
    );
    const team = String(teamName).includes('Alpha') ? 902 : 901;
    await page.goto(`/squad-lab?team=${team}`);
    const filled = page
      .locator('#content [data-testid^="slot-"]:not(:has-text("No player"))')
      .first();
    await expect(filled).toBeVisible();
    const slotId = ((await filled.getAttribute('data-testid')) ?? '').replace('slot-', '');
    await page.getByLabel(`Assign ${name} to slot`).selectOption(slotId);
    await expect(part(page, `incoming-${slotId}`)).toContainText(name);

    await expect(part(page, 'estimate-season-goals')).toContainText('+7.0 goals over 2 matches');
    await expect(part(page, 'estimate-xga')).toContainText('Not estimated');
    await expect(
      part(page, 'estimate-panel').getByText('Estimate', { exact: true }).first(),
    ).toBeVisible();
    expect(requestBody).toMatchObject({
      teamId: team,
      slot: slotId,
      finishingRegresses: false,
      adjustment: 1,
    });

    // Toggling finishing asks again with the new assumption.
    await page.getByLabel('Finishing regresses').check();
    await expect.poll(() => requestBody?.['finishingRegresses']).toBe(true);
  });

  test('`?example=1` opens on a team with a sample swap and the shortlist stays empty', async ({
    page,
  }) => {
    await page.goto('/squad-lab?example=1');
    await expect(page).toHaveURL(/team=\d+/);
    await expect(part(page, 'slot-GK1')).toBeVisible();
    // The fixture may have no scorer from another team; when it has, the swap is already made.
    const incoming = page.locator('#content [data-testid^="incoming-"]');
    if ((await incoming.count()) > 0) {
      await expect(page.getByText('Example', { exact: false }).first()).toBeVisible();
    }
    expect(await page.evaluate(() => localStorage.getItem('scoutlens.shortlist.v1'))).toBeNull();
  });

  test('an empty tray offers the example swap', async ({ page }) => {
    await page.goto('/squad-lab?team=901');
    await page.getByRole('link', { name: 'Try an example swap' }).click();
    await expect(page).toHaveURL(/example=1/);
    await expect(part(page, 'slot-GK1')).toBeVisible();
  });
  test('marks a player already at the selected team and keeps them out of the slots', async ({
    page,
  }) => {
    await addFirstPlayer(page);
    const teamName = await page.evaluate(
      () => JSON.parse(localStorage.getItem('scoutlens.shortlist.v1') ?? '{}').entries[0].team_name,
    );
    await page.goto('/squad-lab');
    await page.getByLabel('Team', { exact: true }).selectOption({ label: teamName });
    await expect(part(page, 'tray-own-reason')).toHaveText(`Already at ${teamName}`);
    await expect(page.getByLabel(/^Assign .* to slot$/)).toBeDisabled();
  });

  test('a scenario link opens in a fresh browser with the swap made and the estimate shown', async ({
    page,
    browser,
    baseURL,
  }) => {
    await addFirstPlayer(page);
    const entry = await page.evaluate(
      () => JSON.parse(localStorage.getItem('scoutlens.shortlist.v1') ?? '{}').entries[0],
    );
    // A team other than the player's own, so he can come in.
    const team = String(entry.team_name).includes('Alpha') ? 902 : 901;

    const context = await browser.newContext({ baseURL: baseURL ?? undefined });
    try {
      const fresh = await context.newPage();
      let requestBody: Record<string, unknown> | null = null;
      await fresh.route('**/api/squad-lab/whatif', async (route) => {
        requestBody = route.request().postDataJSON() as Record<string, unknown>;
        await route.fulfill({ json: RESULT });
      });
      await fresh.goto(`/squad-lab?team=${team}`);
      const filled = fresh.locator('[data-testid^="slot-"]:not(:has-text("No player"))').first();
      await expect(filled).toBeVisible();
      const slotId = ((await filled.getAttribute('data-testid')) ?? '').replace('slot-', '');
      expect(await fresh.evaluate(() => localStorage.getItem('scoutlens.shortlist.v1'))).toBeNull();

      await fresh.goto(
        `/squad-lab?team=${team}&a=${slotId}.${entry.player_id}.${entry.comp_season}&ms=0.5&fr=1`,
      );
      await expect(fresh.getByTestId(`incoming-${slotId}`)).toContainText(entry.name);
      await expect(fresh.getByTestId('tray-from-link')).toContainText(entry.name);
      await expect(fresh.getByTestId('estimate-season-goals')).toBeVisible();
      expect(requestBody).toMatchObject({
        slot: slotId,
        minutesShare: 0.5,
        finishingRegresses: true,
      });
      await expect(fresh.getByLabel('Finishing regresses')).toBeChecked();

      await fresh.getByRole('button', { name: `Add ${entry.name} to shortlist` }).click();
      await expect(fresh.getByTestId('tray-from-link')).toHaveCount(0);
      await expect(fresh.getByTestId('tray-item')).toHaveCount(1);
    } finally {
      await context.close();
    }
  });

  test('long surnames on a phone never run into each other on the pitch', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    // Invented names: the back four, then midfield, each line from left to right.
    const names: Record<string, string> = {
      FB1: 'Alby Winterbottom',
      CB1: 'Bram Thistlewaite',
      CB2: 'Cato Ashby-Carrington',
      FB2: 'Dion Featherstone',
      DM_CM1: 'Emil Featherstone',
      DM_CM2: 'Finn Winterbottom',
    };
    await page.route('**/api/teams/*/lineup**', async (route) => {
      const response = await route.fetch();
      const lineup = (await response.json()) as {
        slots: { slot_id: string; player: Record<string, unknown> | null }[];
      };
      const someone = lineup.slots.find((s) => s.player)?.player;
      lineup.slots.forEach((slot, i) => {
        const name = names[slot.slot_id];
        if (name) slot.player = { ...someone, player_id: 7000 + i, name, nickname: null };
      });
      await route.fulfill({ response, json: lineup });
    });

    // Picking the team, rather than linking to it, has the browser fetch the line-up.
    await page.goto('/squad-lab');
    await page.getByLabel('Team', { exact: true }).selectOption({ label: 'Synthetic FC Alpha' });
    await expect(part(page, 'slot-CB2')).toHaveAccessibleName(
      'Centre-back 2 Cato Ashby-Carrington',
    );
    await expectNamesApart(page, '#content [data-slot-label]');

    // The team page draws its eleven on the server, so the long names are written into its labels.
    await page.goto('/teams/901');
    const board = page.locator('#content').getByTestId('xi-board');
    await expect(board).toBeVisible();
    await board.evaluate(
      (el, surnames) => {
        const places = [...el.querySelectorAll<HTMLElement>('[data-slot-label]')].map((label) => ({
          label,
          x: parseFloat(label.parentElement!.style.left),
          y: parseFloat(label.parentElement!.style.top),
        }));
        // Outfield lines behind the attack: below the top 45% and above the goalkeeper.
        places
          .filter((p) => p.y > 45 && p.y < 85)
          .sort((a, b) => b.y - a.y || a.x - b.x)
          .forEach((p, i) => (p.label.textContent = surnames[i % surnames.length]!));
      },
      Object.values(names).map((n) => n.split(' ').at(-1)!),
    );
    await expectNamesApart(page, '#content [data-testid="xi-board"] [data-slot-label]');
  });
});
