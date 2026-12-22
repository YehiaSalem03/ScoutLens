/**
 * Holds the first paint of a fresh page load until the whole document has been parsed.
 *
 * A route with a loading.tsx streams its skeleton first, and React's last inline script swaps the
 * page in. When a browser paints in between, the heading misses the first paint, and Lighthouse then
 * charges every script on the page to it. With this link a fresh load paints once, with the content;
 * the skeleton still shows when a visitor clicks through to the page.
 *
 * No element has this id, on purpose: a missing target holds until the document ends, which is after
 * the swap. An element inside the page is too early, because React sends some of the page's blocks,
 * and the swap itself, after it.
 *
 * It belongs in the route's layout.tsx: React drops it inside a loading.tsx, and inside the page it
 * would arrive too late. Do not use it on a page that streams slow parts in later: it waits for them
 * too. Browsers without `rel="expect"` ignore it and may paint the skeleton first.
 *
 * It narrows the race, it does not end it: when the API is slow, React can put the swap off for a
 * moment and the skeleton is painted first after all. Home has no loading.tsx for that reason.
 */
export function HoldFirstPaint() {
  return <link rel="expect" href="#document-end" blocking="render" />;
}
