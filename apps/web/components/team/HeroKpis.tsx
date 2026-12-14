import type { Card } from '@scoutlens/shared';
import { strings } from '@/lib/strings';
import { formatStat, num, str } from './read';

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

/**
 * The metrics where the team is furthest from mid-table, chosen by the server (most extreme
 * league rank). Each figure prints its rank and which end of the league it is, in words, so a
 * "bad" extreme and a "good" one differ in what they say, not in hue. The tiles are divided by
 * pitch lines rather than boxed.
 */
export function HeroKpis({ card }: { card: Card }) {
  const T = strings.teams.hero;
  return (
    <dl
      data-testid="hero-kpis"
      className="grid divide-y-2 divide-line border-y-2 border-line sm:grid-cols-3 sm:divide-x-2 sm:divide-y-0"
    >
      {card.kpis.map((k, i) => {
        const value = num(k.value);
        const rank = num(k.rank);
        const of = num(k.of);
        const end = str(k.end);
        return (
          <div key={str(k.id, String(i))} className="space-y-1 py-4 sm:px-5 sm:first:pl-0">
            <dt className="text-base text-chalk-2">{str(k.label)}</dt>
            <dd className="type-display num text-3xl leading-none">
              {value === null ? 'n/a' : formatStat(value, str(k.unit), str(k.id))}
            </dd>
            <dd className="text-base text-chalk-2">
              {`${rank !== null && of !== null ? T.rank(rank, of) : ''}${rankMeaning(str(k.id), end)}`}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
