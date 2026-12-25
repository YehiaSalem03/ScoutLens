/**
 * Takes an unproven adjective out of a sentence that is right without it.
 *
 * Design position: most drafts that fail the check fail on one word of praise ("a strong run") in
 * front of figures that are correct. Leaving the word out claims less, so code may do it, and the
 * answer is not lost to a second draft. A word the sentence hangs on ("is weak") cannot be left
 * out, so that sentence still fails.
 */
const ADJECTIVES =
  'elite|strong|excellent|outstanding|impressive|superb|great|good|solid|exceptional|brilliant|average|poor|weak';
const LINKED = /\b(?:is|are|was|were|be|been|looks?|very|more|less|rated|ranked|as|and|or)\s+$/i;
/** "Had a poor season" says nothing without its adjective. */
const EMPTY_ALONE =
  /^(?:season|year|campaign|run|spell|stretch|start|finish|record|form|team|side|player|striker|defender|midfielder|option|choice|fit|level|rate|performance|display|output|attack|defen[cs]e)s?\b/i;
const NOT_A_NOUN =
  /^(?:and|or|but|in|on|at|for|with|than|by|to|of|from|across|because|while|as)\b/i;

export function withoutAdjective(line: string, word: string): string {
  if (!new RegExp(`^(?:${ADJECTIVES})$`, 'i').test(word)) return line;
  return line.replace(
    new RegExp(`\\b(an?\\s+)?${word}\\s+(?=(\\p{L}+))`, 'giu'),
    (whole: string, article: string | undefined, noun: string, at: number) => {
      if (LINKED.test(line.slice(0, at)) || NOT_A_NOUN.test(noun)) return whole;
      if (article && EMPTY_ALONE.test(noun)) return whole;
      if (!article) return '';
      const a = /^[aeiou]/i.test(noun) ? 'an' : 'a';
      return `${article.startsWith('A') ? a.charAt(0).toUpperCase() + a.slice(1) : a} `;
    },
  );
}
