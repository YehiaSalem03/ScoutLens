import { expect, type Locator } from '@playwright/test';

/**
 * Waits until React has attached to an element. The server renders pages complete, so a control is
 * visible (and a card reads "ready") before it can be used, and on a busy machine a click in that
 * window is lost. Wait on the control itself: Suspense boundaries hydrate one by one, so no
 * page-wide signal is enough. React marks each element it has taken over with a `__reactProps` key.
 */
export async function hydrated(locator: Locator): Promise<Locator> {
  await expect
    .poll(
      () =>
        locator.evaluate((el) => Object.keys(el).some((key) => key.startsWith('__reactProps$'))),
      // Longer than a plain assertion: on a loaded machine the scripts themselves take a while.
      { timeout: 15_000 },
    )
    .toBe(true);
  return locator;
}
