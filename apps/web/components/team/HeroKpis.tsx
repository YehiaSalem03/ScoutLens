import type { Card } from '@scoutlens/shared';
import type { Tone } from '@/components/ui/Badge';
import { Stat, StatGrid } from '@/components/ui/Stat';
import { strings } from '@/lib/strings';
import { formatStat, num, str } from './read';

/** The tile's tone follows the server's judgement; the words in the hint carry the same message. */
const TONE: Record<string, Tone> = {
  positive: 'positive',
  negative: 'negative',
  neutral: 'neutral',
};

/**
 * The metrics where the team is furthest from mid-table, chosen by the server (most extreme
 * league rank). Each tile prints its rank and which end of the league it is, so a "bad" extreme
 * and a "good" one differ in words and colour, not hue alone.
 */
/** What a rank means for this metric, so "2nd of 20" never leaves the reader guessing which end is good. */
function rankMeaning(id: string, end: string): string {
  const p = strings.teams.polarity[id];
  const phrase =
    end === 'top' || end === 'bottom'
      ? (p?.[end] ?? strings.teams.hero[end])
      : end === 'middle'
        ? strings.teams.hero.middle
        : '';
  if (!phrase && !p) return '';
  return ` · ${[phrase, p ? `(${p.note})` : ''].filter(Boolean).join(' ')}`;
}

export function HeroKpis({ card }: { card: Card }) {
  const T = strings.teams.hero;
  return (
    <StatGrid testId="hero-kpis">
      {card.kpis.map((k, i) => {
        const value = num(k.value);
        const rank = num(k.rank);
        const of = num(k.of);
        const end = str(k.end);
        return (
          <Stat
            key={str(k.id, String(i))}
            label={str(k.label)}
            value={value === null ? 'n/a' : formatStat(value, str(k.unit))}
            tone={TONE[str(k.tone)] ?? 'neutral'}
            hint={`${rank !== null && of !== null ? T.rank(rank, of) : ''}${rankMeaning(str(k.id), end)}`}
          />
        );
      })}
    </StatGrid>
  );
}
