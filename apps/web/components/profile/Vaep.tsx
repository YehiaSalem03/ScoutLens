'use client';

import type { Card } from '@scoutlens/shared';
import Link from 'next/link';
import { Stagger } from '@/components/motion/Stagger';
import { strings } from '@/lib/strings';
import { MetricBar } from './MetricBar';

type Row = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/**
 * VAEP per 90 split by what the player did. Each row is the shared percentile bar (position group), with
 * the figure printed beside it and the chance-versus-prevention split in the row's text, so the bar never
 * carries the value alone. A group with no percentile (keeper, fouls) states "n/a" instead of an empty bar.
 */
export function VaepVisual({ card }: { card: Card }) {
  const V = strings.profile.vaep;
  const rows = card.rows.flatMap((r: Row) => {
    const label = str(r['label']);
    const per90 = num(r['per90']);
    if (label === null || per90 === null) return [];
    return [
      {
        id: str(r['group']) ?? label,
        label,
        per90,
        off: num(r['offensive_per90']) ?? 0,
        def: num(r['defensive_per90']) ?? 0,
        percentile: num(r['percentile']),
      },
    ];
  });
  if (rows.length === 0) return <p className="text-base text-chalk-2">{V.empty}</p>;
  return (
    <ul className="space-y-3" aria-label={card.title}>
      {rows.map((r) => (
        <li key={r.id} className="space-y-1">
          <MetricBar label={r.label} percentile={r.percentile} display={V.perNinety(r.per90)} />
          <p className="text-sm text-chalk-2">{V.split(r.off, r.def)}</p>
        </li>
      ))}
    </ul>
  );
}

/** The few biggest actions; each opens the replay at that event. */
export function TopActionsVisual({ card }: { card: Card }) {
  const V = strings.profile.vaep;
  const rows = card.rows.flatMap((r: Row) => {
    const matchId = num(r['match_id']);
    const idx = num(r['idx']);
    const label = str(r['label']);
    const minute = num(r['minute']);
    const vaep = num(r['vaep']);
    if (matchId === null || idx === null || label === null || minute === null || vaep === null)
      return [];
    return [
      {
        key: str(r['event_id']) ?? `${matchId}-${idx}`,
        matchId,
        idx,
        label,
        minute,
        vaep,
        opponent: str(r['opponent']),
      },
    ];
  });
  if (rows.length === 0) return <p className="text-base text-chalk-2">{V.topEmpty}</p>;
  return (
    <div role="group" aria-label={card.title}>
      <Stagger as="ol" className="divide-y divide-line">
        {rows.map((r) => (
          <Link
            key={r.key}
            href={`/matches/${r.matchId}/replay?from=${r.idx}`}
            className="group flex items-baseline justify-between gap-3 py-2 text-base text-chalk hover:bg-slate-2 focus-visible:outline-2"
          >
            <span className="min-w-0">
              <span className="font-medium">{r.label}</span>{' '}
              <span className="text-chalk-2">
                {V.minute(r.minute)}
                {r.opponent ? ` ${V.against(r.opponent)}` : ''}
              </span>
            </span>
            <span className="flex shrink-0 items-baseline gap-3">
              <span className="tabular-nums">{V.value(r.vaep)}</span>
              <span className="inline-flex items-baseline gap-1 text-sm text-chalk-2">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 8 8"
                  className="size-2 translate-x-0 fill-current transition-transform duration-150 group-hover:translate-x-1 group-focus-visible:translate-x-1 motion-reduce:transition-none"
                >
                  <path d="M1 0.5L7.5 4L1 7.5Z" />
                </svg>
                <span>
                  {V.watchLink}
                  <span className="sr-only"> {V.watchHidden}</span>
                </span>
              </span>
            </span>
          </Link>
        ))}
      </Stagger>
    </div>
  );
}
