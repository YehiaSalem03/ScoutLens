import Link from 'next/link';
import type { Card } from '@scoutlens/shared';
import { MagnetToken } from '@/components/ui/MagnetToken';
import { displayName } from '@/lib/format';
import { strings } from '@/lib/strings';

interface BenchRow {
  playerId: number;
  compSeason: string;
  name: string;
  team: string | null;
  role: string | null;
  score: number | null;
}

/** Narrow the preview rows; a row without an id or a name is dropped rather than rendered broken. */
export function readBenchRows(card: Card): BenchRow[] {
  return card.rows.flatMap((r) =>
    typeof r.player_id === 'number' &&
    typeof r.comp_season === 'string' &&
    typeof r.name === 'string'
      ? [
          {
            playerId: r.player_id,
            compSeason: r.comp_season,
            name: displayName({
              name: r.name,
              nickname: typeof r.nickname === 'string' ? r.nickname : null,
            }),
            team: typeof r.team_name === 'string' ? r.team_name : null,
            role: typeof r.position === 'string' ? r.position : null,
            score: typeof r.score === 'number' ? r.score : null,
          },
        ]
      : [],
  );
}

/**
 * The profile's similar players as a bench of magnets. Every row is a link to that player, so the
 * preview is a way forward and not a dead end.
 */
export function SimilarBench({ card }: { card: Card }) {
  const rows = readBenchRows(card);
  return (
    <ol aria-label={card.title} className="grid gap-1">
      {rows.map((r) => {
        const score = r.score === null ? null : strings.similar.score(r.score);
        return (
          <li key={`${r.playerId}-${r.compSeason}`}>
            <Link
              href={`/players/${r.playerId}?comp=${encodeURIComponent(r.compSeason)}`}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-board px-3 py-2 transition-colors duration-(--dur-1) hover:bg-slate-2"
            >
              <MagnetToken name={r.name} tone="blue" size="md" label="" />
              <span className="min-w-0">
                <strong className="block truncate text-lg">{r.name}</strong>
                <span className="block truncate text-sm text-chalk-2">
                  {[r.team, r.role].filter(Boolean).join(', ')}
                </span>
              </span>
              {score && <span className="type-display num text-lg">{score}</span>}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
