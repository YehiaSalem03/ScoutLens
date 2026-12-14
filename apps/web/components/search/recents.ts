/** Recently opened results, kept in this browser only. */
export const RECENTS_KEY = 'scoutlens.palette.recent.v1';
const MAX_RECENTS = 5;

export interface RecentItem {
  id: string;
  label: string;
  hint?: string;
  href: string;
}

export function readRecents(): RecentItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENTS_KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (r): r is RecentItem =>
        !!r &&
        typeof (r as RecentItem).id === 'string' &&
        typeof (r as RecentItem).label === 'string' &&
        typeof (r as RecentItem).href === 'string',
    );
  } catch {
    return [];
  }
}

export function recordRecent(item: RecentItem): void {
  try {
    const next = [item, ...readRecents().filter((r) => r.id !== item.id)].slice(0, MAX_RECENTS);
    localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
  } catch {
    /* storage blocked: recents are a convenience */
  }
}

export function clearRecents(): void {
  try {
    localStorage.removeItem(RECENTS_KEY);
  } catch {
    /* nothing to clear */
  }
}
