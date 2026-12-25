/**
 * Spotting a name in free text, including the surnames that are also ordinary words.
 *
 * Design position: "young strikers" and "field tilt" are football talk, not people. A surname from
 * this list counts as a name only when it is capitalised in the middle of a sentence; a full name
 * always counts. The price is that a sentence opening on such a surname alone goes unread, which
 * is cheaper than refusing every answer about young players.
 */
export const COMMON_WORD_SURNAMES: ReadonlySet<string> = new Set(
  (
    'allen baker barker barrow blind brown butcher chambers coates cook cork crouch dyer field ' +
    'fletcher foster francis given gray green hart hazard jones junior king lens long love ' +
    'martial mason moses noble reed rose ruddy shaw smith sterling stones walker ward weir ' +
    'winks wisdom wright young'
  ).split(' '),
);

/** Without accents, keeping every character in place so positions still line up with the text. */
export function plainText(text: string): string {
  return Array.from(text.normalize('NFC'), (ch) => {
    const bare = ch.normalize('NFD').replace(/\p{M}/gu, '');
    return bare.length === ch.length ? bare : ch;
  })
    .join('')
    .replace(/[’‘]/g, "'");
}

/** A name as compared: lower case, no accents, single apostrophes. */
export function foldedName(name: string): string {
  return plainText(name.replaceAll("''", "'")).toLowerCase();
}

export interface NameForm {
  /** Folded with `foldedName`. */
  text: string;
  /** A player's last name on its own. */
  surname: boolean;
}

/** The ways a player or team may be written. Very short surnames collide with words. */
export function nameForms(name: string, aliases: readonly string[], isPlayer: boolean): NameForm[] {
  const full = [name, ...aliases].map(foldedName).filter((f) => f.length > 0);
  const forms = full.map((text) => ({ text, surname: false }));
  const last = foldedName(name).split(/\s+/).at(-1);
  if (isPlayer && last && last.length > 3 && !full.includes(last))
    forms.push({ text: last, surname: true });
  return forms;
}

function midSentence(text: string, index: number): boolean {
  const before = text.slice(0, index).replace(/[\s"'“(*_]+$/, '');
  return before !== '' && !/[.!?:]$/.test(before);
}

/**
 * Where `form` is written in `plain` (the output of `plainText`). A surname must be capitalised
 * unless `anyCase` says the text is a user's, who may not bother.
 */
export function findForm(plain: string, form: NameForm, anyCase = false): number[] {
  const lower = plain.toLowerCase();
  const common = COMMON_WORD_SURNAMES.has(form.text);
  const found: number[] = [];
  for (let at = lower.indexOf(form.text); at !== -1; at = lower.indexOf(form.text, at + 1)) {
    const before = lower[at - 1] ?? '';
    const after = lower[at + form.text.length] ?? '';
    if (/[\p{L}\p{N}]/u.test(before) || /[\p{L}\p{N}]/u.test(after)) continue;
    const capital = /\p{Lu}/u.test(plain[at] as string);
    if (common && !(capital && midSentence(plain, at))) continue;
    if (!common && form.surname && !anyCase && !capital) continue;
    found.push(at);
  }
  return found;
}
