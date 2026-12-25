import { expect, test, type Page } from '@playwright/test';

/** A minimal frame, enough for the screen to draw (shape: GET /matches/:id/replay). */
function frame(idx: number, over: Record<string, unknown> = {}) {
  return {
    idx,
    period: 1,
    minute: idx,
    second: 0,
    t_ms: idx * 60_000,
    event: {
      type: 'Pass',
      outcome: null,
      team_id: 901,
      side: 'home',
      player_id: 1,
      player_name: 'Mock Player',
      key_pass_player_id: null,
      x: 50,
      y: 40,
      end_x: 60,
      end_y: 40,
      xg: null,
      xt_added: null,
      aerial_won: false,
      aerial_lost: false,
      counterpress: false,
    },
    score: { home: 0, away: 0 },
    xg: { home: 0.12, away: 0 },
    momentum: { home: 0.1, away: 0.05 },
    sub_impact: [],
    final: false,
    ...over,
  };
}

/** Opens the first match's replay, past the pre-kick-off board unless `start` is false. */
async function openFirstReplay(page: Page, start = true) {
  await page.goto('/matches');
  const rows = page.getByTestId('match-row');
  await expect(rows.first()).toBeVisible();
  await rows.first().getByRole('link').click();
  await expect(page).toHaveURL(/\/matches\/\d+\/replay/);
  if (start) await page.getByRole('button', { name: 'Watch the full match' }).click();
}

test.describe('Match replay', () => {
  test('opens on the pre-kick-off board and streams nothing until play', async ({ page }) => {
    let streams = 0;
    await page.route(/\/api\/matches\/\d+\/replay/, (route) => {
      streams += 1;
      return route.continue();
    });
    await openFirstReplay(page, false);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(' v ');
    await expect(page.getByTestId('pre-kickoff')).toBeVisible();
    await expect(page.getByTestId('prematch-team')).toHaveCount(2);
    // The fixture's starting XI records a 4-3-3 for each side.
    await expect(page.getByTestId('prematch-formation').first()).toContainText('Formation 4-3-3');
    await expect(page.getByRole('region', { name: /final score/i })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Watch the full match' })).toBeVisible();
    expect(streams).toBe(0);
  });

  test('streams frames one by one, which compression must not hold back', async ({ page }) => {
    await page.goto('/matches');
    const href = await page
      .getByTestId('match-row')
      .first()
      .getByRole('link')
      .first()
      .getAttribute('href');
    const id = /\/matches\/(\d+)/.exec(href ?? '')?.[1];
    const stream = await page.evaluate(async (url) => {
      const res = await fetch(url);
      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
      // One read can carry several frames, so note when each frame arrived, not each read.
      const frames: { t_ms: number; at: number }[] = [];
      let text = '';
      // The match opens with a few frames at 0:00; stop at the first one after the clock moves.
      while (!frames.some((f) => f.t_ms > 0)) {
        const { done, value } = await reader.read();
        if (done) break;
        const at = performance.now();
        const messages = (text + value).split('\n\n');
        text = messages.pop()!;
        for (const message of messages) {
          const data = /^data: (.*)$/m.exec(message)?.[1];
          if (data) frames.push({ t_ms: JSON.parse(data).t_ms, at });
        }
      }
      await reader.cancel();
      return { encoding: res.headers.get('content-encoding'), frames };
    }, `/api/matches/${id}/replay?from=0&speed=20`);
    expect(stream.encoding).toBeNull();
    const next = stream.frames.findIndex((f) => f.t_ms > 0);
    expect(next).toBeGreaterThan(0);
    // The API waits 750 ms between these two. Held back, they would arrive together.
    expect(stream.frames[next]!.at - stream.frames[next - 1]!.at).toBeGreaterThan(100);
  });

  test('shows the full-time stats and links every line-up name to a profile', async ({ page }) => {
    await openFirstReplay(page, false);
    const panel = page.getByTestId('fulltime-stats');
    await expect(panel.getByRole('heading', { name: 'Full-time stats' })).toBeVisible();
    expect(await panel.getByTestId('fulltime-row').count()).toBeGreaterThanOrEqual(12);
    await expect(panel.getByTestId('fulltime-cards')).toBeVisible();
    // One link per player: the disc and the name label are the same link.
    const home = page.getByTestId('prematch-team').first();
    const links = home.getByRole('link');
    expect(await links.count()).toBeGreaterThanOrEqual(11);
    await links.first().click();
    await expect(page).toHaveURL(/\/players\/\d+/);
  });

  test('follows a player while paused and keeps the totals, in the URL', async ({ page }) => {
    await openFirstReplay(page, false);
    await page.getByRole('group', { name: 'Speed' }).getByRole('button', { name: '20×' }).click();
    await page.getByRole('button', { name: 'Watch the full match' }).click();
    await expect(page.getByTestId('event-feed').getByRole('listitem').first()).not.toHaveText(
      'Waiting for the first event.',
      { timeout: 20_000 },
    );
    await page.getByRole('button', { name: 'Pause' }).click();
    const select = page.getByLabel('Follow a player');
    await select.selectOption({ index: 1 });
    await select.selectOption({ index: 1 });
    await expect(page.getByTestId('follow-card')).toHaveCount(2);
    await expect(page).toHaveURL(/follow=\d+(%2C|,)\d+/);
    const table = page.getByTestId('player-stats');
    await expect(table.getByRole('columnheader', { name: /Rating/ })).toBeVisible();
    await table
      .getByRole('button', { name: /^Stop following / })
      .first()
      .click();
    await expect(page.getByTestId('follow-card')).toHaveCount(1);
  });

  test('streams the real fixture match through the proxy, then pauses', async ({ page }) => {
    await openFirstReplay(page, false);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(' v ');
    await page.getByRole('group', { name: 'Speed' }).getByRole('button', { name: '20×' }).click();
    await page.getByRole('button', { name: 'Watch the full match' }).click();
    // Frames must arrive as they are sent: a buffering proxy would leave the status on "Connecting".
    await expect(page.getByTestId('replay-status')).toHaveAttribute('data-status', 'live', {
      timeout: 20_000,
    });
    await expect(page.getByTestId('event-feed').getByRole('listitem').first()).not.toHaveText(
      'Waiting for the first event.',
    );
    await expect(page.getByTestId('clock')).not.toHaveText('0:00');
    await expect(page.getByTestId('live-ball')).toBeAttached();
    await expect(page.getByRole('img', { name: /Shot map/ })).toBeVisible();
    await expect(page.getByRole('img', { name: /^Pass network/ })).toBeVisible({ timeout: 30_000 });

    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(page.getByTestId('replay-status')).toHaveAttribute('data-status', 'paused');
    const frozen = await page.getByTestId('clock').innerText();
    await page.waitForTimeout(1200);
    expect(await page.getByTestId('clock').innerText()).toBe(frozen);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByTestId('replay-status')).toHaveAttribute('data-status', 'live');
  });

  test('plays a stream to full time and offers to start again', async ({ page }) => {
    const sse =
      `id: 1\ndata: ${JSON.stringify(frame(1))}\n\n` +
      `id: 2\ndata: ${JSON.stringify(frame(2, { minute: 90, score: { home: 2, away: 1 }, final: true }))}\n\n` +
      `event: end\ndata: {"last_idx":2}\n\n`;
    await page.route(/\/api\/matches\/\d+\/replay/, (route) =>
      route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse }),
    );
    await openFirstReplay(page);
    await expect(page.getByTestId('replay-status')).toHaveAttribute('data-status', 'ended');
    await expect(page.getByTestId('scoreline')).toHaveText('2 - 1');
    await expect(page.getByTestId('live-ball')).toBeAttached();
    await expect(page.getByRole('button', { name: 'Replay from the start' })).toBeVisible();
    // At full time the table switches to the API figures, with the two newer columns.
    const table = page.getByTestId('player-stats');
    await expect(table.getByRole('columnheader', { name: /Aerials/ })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: /Counterpressures/ })).toBeVisible();
  });

  test('a stream that cannot start says so and can be retried', async ({ page }) => {
    let calls = 0;
    await page.route(/\/api\/matches\/\d+\/replay/, (route) => {
      calls += 1;
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: '{"message":"boom"}',
      });
    });
    await openFirstReplay(page);
    await expect(page.getByTestId('replay-status')).toHaveAttribute('data-status', 'error');
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      'live stream is unavailable',
    );
    const before = calls;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect.poll(() => calls).toBeGreaterThan(before);
  });

  test('an unknown match is a real 404', async ({ page }) => {
    const res = await page.goto('/matches/999999999/replay');
    expect(res?.status()).toBe(404);
  });
});

test.describe('Match replay with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('plays, pauses and still shows the ball and the clock', async ({ page }) => {
    await openFirstReplay(page, false);
    await page.getByRole('group', { name: 'Speed' }).getByRole('button', { name: '20×' }).click();
    await page.getByRole('button', { name: 'Watch the full match' }).click();
    await expect(page.getByTestId('replay-status')).toHaveAttribute('data-status', 'live', {
      timeout: 20_000,
    });
    await expect(page.getByTestId('clock')).not.toHaveText('0:00');
    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(page.getByTestId('replay-status')).toHaveAttribute('data-status', 'paused');
    await expect(page.getByTestId('live-ball')).toBeAttached();
    await expect(page.getByTestId('clock')).toHaveText(/^\d+:\d{2}$/);
  });
});
