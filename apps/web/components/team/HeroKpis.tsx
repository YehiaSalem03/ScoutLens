import type { Card } from '@scoutlens/shared';
import { Reveal } from '@/components/motion/Reveal';
import { Term } from '@/components/ui/Term';
import { STAGGER } from '@/lib/motion';
import { strings } from '@/lib/strings';
import { TEAM_STAT_TERMS } from '@/lib/term-for';
import { formatStat, num, str } from './read';

/**
 * The metrics where the team is furthest from mid-table, chosen by the server (most extreme
 * league rank). Each figure prints its rank among the league's teams. The tiles are divided by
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
        return (
          <Reveal
            key={str(k.id, String(i))}
            delay={i * STAGGER}
            className="space-y-1 py-4 sm:px-5 sm:first:pl-0"
          >
            <dt className="text-base text-chalk-2">
              {TEAM_STAT_TERMS[str(k.id)] ? (
                <Term id={TEAM_STAT_TERMS[str(k.id)] as string}>{str(k.label)}</Term>
              ) : (
                str(k.label)
              )}
            </dt>
            <dd className="type-display num text-3xl leading-none">
              {value === null ? 'n/a' : formatStat(value, str(k.unit), str(k.id))}
            </dd>
            <dd className="text-base text-chalk-2">
              {rank !== null && of !== null ? T.rank(rank, of) : ''}
            </dd>
          </Reveal>
        );
      })}
    </dl>
  );
}
