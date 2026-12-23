/**
 * How the palette compares what was typed with what it lists. Each word is looked for on its own,
 * so "leicester chelsea" finds a match and "man city" finds Manchester City. The player search is
 * not filtered here: the API gets the text as typed.
 */

/** Lower case, accents removed, so "Ozil" finds "Özil". */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** The words to look for. A "v" or "vs" between two others only joins two teams, so it is dropped. */
export function queryWords(query: string): string[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return words.filter((w, i) => i === 0 || i === words.length - 1 || !/^vs?\.?$/.test(w));
}

/** Whether every word is in one of the fields; different words may be in different fields. */
export function hasWords(
  words: readonly string[],
  ...fields: (string | null | undefined)[]
): boolean {
  const text = fold(fields.filter(Boolean).join(' '));
  return words.every((w) => text.includes(w));
}

/** Short names people type that are not part of the full one. Deliberately very few. */
const NICKNAMES: Record<string, string> = {
  'manchester united': 'man utd',
  'tottenham hotspur': 'spurs',
};

export function teamNickname(team: string): string | undefined {
  return NICKNAMES[fold(team)];
}
