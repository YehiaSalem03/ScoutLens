import type { Card } from '@scoutlens/shared';
import { strings } from '@/lib/strings';
import { formatStat, num, str } from './read';

const TONE_BORDER: Record<string, string> = {
  positive: 'border-positive/60',
  negative: 'border-negative/60',
  neutral: 'border-line',
};

/**
 * The metrics where the team is furthest from mid-table, chosen by the server (most extreme
 * league rank). Each tile prints its rank and which end of the league it is, so a "bad" extreme
 * and a "good" one differ in words and border, not hue alone.
 */
/** What a rank means for this metric, so "2nd of 20" never leaves the reader guessing which end is good. */
function rankMeaning(id: string, end: string): string {
  const p = strings.teams.polarity[id];
  const phrase = end === 'top' || end === 'bottom' ? (p?.[end] ?? strings.teams.hero[end]) : end === 'middle' ? strings.teams.hero.middle : '';
  if (!phrase && !p) return '';
  return ` · ${[phrase, p ? `(${p.note})` : ''].filter(Boolean).join(' ')}`;
}

export function HeroKpis({ card }: { card: Card }) {
  const T = strings.teams.hero;
  return (
    <dl data-testid="hero-kpis" className="grid gap-3 sm:grid-cols-3">
      {card.kpis.map((k, i) => {
        const value = num(k.value);
        const rank = num(k.rank);
        const of = num(k.of);
        const end = str(k.end);
        return (
          <div key={str(k.id, String(i))} className={`rounded-md border bg-surface-raised p-3 ${TONE_BORDER[str(k.tone)] ?? 'border-line'}`}>
            <dt className="text-xs text-ink-muted">{str(k.label)}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{value === null ? 'n/a' : formatStat(value, str(k.unit))}</dd>
            <dd className="text-xs text-ink-muted">
              {rank !== null && of !== null ? T.rank(rank, of) : ''}
              {rankMeaning(str(k.id), end)}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
