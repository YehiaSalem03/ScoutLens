import type { Card } from '@scoutlens/shared';
import { Reveal } from '@/components/motion/Reveal';
import { MagnetToken } from '@/components/ui/MagnetToken';
import { dur } from '@/lib/motion';
import { strings } from '@/lib/strings';
import { MAGNET_TONES } from './tones';

export interface PlayerVerdictRow {
  playerId: number;
  name: string;
  best: string[];
  weakest: string[];
}

const strs = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

/** The overall "pick X if you need..." lines the API built from percentiles (never recomputed here). */
export function readVerdictLines(card: Card): string[] {
  const verdict = card.meta.verdict as { lines?: unknown } | undefined;
  return strs(verdict?.lines);
}

/** One row per player: best and weakest metric families in words. */
export function readVerdictRows(card: Card): PlayerVerdictRow[] {
  return card.rows.flatMap((r) =>
    typeof r.player_id === 'number'
      ? [
          {
            playerId: r.player_id,
            name: typeof r.name === 'string' ? r.name : '',
            best: strs(r.best),
            weakest: strs(r.weakest),
          },
        ]
      : [],
  );
}

/** The conclusion comes last: after the metric bars have grown and the "best" badges have popped. */
const VERDICT_DELAY = dur.slow + dur.hero;

/**
 * The verdict under the page title: the overall lines first, then each player's strongest and
 * weakest areas. Deterministic text from the API, so every sentence traces to the metric table.
 */
export function VerdictBlock({ card }: { card: Card }) {
  const V = strings.compare.verdict;
  const lines = readVerdictLines(card);
  const rows = readVerdictRows(card);
  return (
    <Reveal delay={VERDICT_DELAY}>
      <section aria-label={V.label} data-testid="compare-verdict" className="space-y-3">
        <ul className="max-w-prose space-y-1 text-lg leading-snug text-chalk">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((r, i) => (
            <li key={r.playerId} className="flex items-start gap-2 text-sm">
              <span aria-hidden="true" className="shrink-0">
                <MagnetToken name={r.name} tone={MAGNET_TONES[i] ?? 'neutral'} size="sm" />
              </span>
              <div className="min-w-0">
                <p className="font-semibold text-chalk">{r.name}</p>
                {r.best.length === 0 ? (
                  <p className="text-chalk-2">{V.none}</p>
                ) : (
                  <>
                    <p className="text-chalk-2">
                      {V.strongest}: {r.best.join(', ')}
                    </p>
                    {r.weakest.length > 0 && (
                      <p className="text-chalk-2">
                        {V.weakest}: {r.weakest.join(', ')}
                      </p>
                    )}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
        <p className="text-sm text-chalk-2">{strings.compare.verdictFootnote}</p>
      </section>
    </Reveal>
  );
}
