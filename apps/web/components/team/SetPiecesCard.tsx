'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import type { Card } from '@scoutlens/shared';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { Term } from '@/components/ui/Term';
import { fetchTeamSetPieces, type TeamSetPieces } from '@/lib/api';
import { strings } from '@/lib/strings';
import { RankRuler } from './RankRuler';
import { num } from './read';
import { SetPieceMaps, type SetPieceFilter } from './SetPieceMaps';

type Side = 'for' | 'against';
type Row = Record<string, unknown>;

const SIDES: readonly Side[] = ['for', 'against'];
const TYPES = ['corner', 'free_kick', 'direct_free_kick', 'long_throw'] as const;

interface Totals {
  restarts: number | null;
  shots: number;
  goals: number;
  xg: number | null;
}

interface Rank {
  rank: number;
  lo: number;
  hi: number;
}

function totalsOf(r: Row): Totals {
  return {
    restarts: num(r.restarts),
    shots: num(r.shots) ?? 0,
    goals: num(r.goals) ?? 0,
    xg: num(r.xg),
  };
}

/** A rank and its likely range; all three or none, so a rank is never shown without its range. */
function rankOf(r: Row | undefined, measure: 'xg' | 'shots'): Rank | null {
  const rank = num(r?.[`rank_${measure}`]);
  const lo = num(r?.[`rank_${measure}_lo`]);
  const hi = num(r?.[`rank_${measure}_hi`]);
  return rank === null || lo === null || hi === null ? null : { rank, lo, hi };
}

const rowOf = (card: Card, side: Side, origin: string): Row | undefined =>
  card.rows.find((r) => r.side === side && r.origin === origin);

const subtotalOf = (card: Card, side: Side): Row | undefined =>
  card.kpis.find((k) => k.id === `set_pieces_${side}`);

function Heading({ children }: { children: ReactNode }) {
  return <h3 className="text-base font-semibold text-chalk">{children}</h3>;
}

function RankLine({
  side,
  measure,
  label,
  place,
  of,
  noXg,
}: {
  side: Side;
  measure: 'xg' | 'shots';
  label: ReactNode;
  place: Rank | null;
  of: number;
  noXg: boolean;
}) {
  const T = strings.teams.setPieces;
  return (
    <div data-testid={`rank-${side}-${measure}`}>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-medium text-chalk">{label}</span>
        {place && (
          <span className="num text-chalk">{T.rankText(place.rank, place.lo, place.hi, side)}</span>
        )}
      </p>
      {place ? (
        <RankRuler {...place} of={of} />
      ) : (
        <p className="text-sm text-chalk-2">{measure === 'xg' && noXg ? T.noRankNoXg : T.noRank}</p>
      )}
    </div>
  );
}

/** One side's answer: goals against xG, the range those chances give, and the league ranks. */
function Summary({ card, side }: { card: Card; side: Side }) {
  const T = strings.teams.setPieces;
  const kpi = subtotalOf(card, side);
  if (!kpi) return null;
  const { shots, goals, xg } = totalsOf(kpi);
  const of = num(kpi.of) ?? 0;
  const lo = num(kpi.goals_lo);
  const hi = num(kpi.goals_hi);
  const corner = rowOf(card, side, 'corner');
  const cornerParts = (
    [
      [rankOf(corner, 'xg'), T.cornerXg],
      [rankOf(corner, 'shots'), T.cornerShots],
    ] as const
  ).flatMap(([p, words]) => (p ? [words(T.rankText(p.rank, p.lo, p.hi, side))] : []));
  const title = side === 'for' ? T.dangerTitle : T.defendTitle;
  const headline = side === 'for' ? T.headline : T.concededHeadline;
  return (
    <section data-testid={`set-piece-summary-${side}`} className="min-w-0 space-y-3">
      <div>
        <Heading>{title}</Heading>
        <p className="num mt-1 text-xl font-semibold text-chalk">{headline(goals, xg, shots)}</p>
        {lo !== null && hi !== null && (
          <p className="num text-sm text-chalk-2">{T.usualRange(lo, hi)}</p>
        )}
      </div>
      {of < 2 ? (
        <p className="text-sm text-chalk-2">{T.noRankOneTeam}</p>
      ) : (
        <>
          <RankLine
            side={side}
            measure="xg"
            label={<Term id="xg">{T.xgLabel}</Term>}
            place={rankOf(kpi, 'xg')}
            of={of}
            noXg={xg === null}
          />
          <RankLine
            side={side}
            measure="shots"
            label={
              <>
                {T.shotsLabel} <span className="num">{shots}</span>
              </>
            }
            place={rankOf(kpi, 'shots')}
            of={of}
            noXg={xg === null}
          />
          {cornerParts.length > 0 && (
            <p className="num text-sm text-chalk-2">{T.cornerRanks(cornerParts)}</p>
          )}
        </>
      )}
    </section>
  );
}

/** The four types and their total, then a sentence that closes the books on the rest. */
function TypeTable({ card, side }: { card: Card; side: Side }) {
  const T = strings.teams.setPieces;
  const kpi = subtotalOf(card, side);
  const rows = [
    ...TYPES.flatMap((origin) => {
      const r = rowOf(card, side, origin);
      return r ? [{ key: origin, label: T.filters[origin], ...totalsOf(r) }] : [];
    }),
    ...(kpi ? [{ key: 'total', label: T.total, ...totalsOf(kpi) }] : []),
  ];
  const count = (v: number | string | null) => v ?? strings.profile.notAvailable;
  const columns: Column<(typeof rows)[number]>[] = [
    { key: 'type', header: T.columns.type, cell: (r) => r.label },
    {
      key: 'restarts',
      header: side === 'for' ? T.columns.taken : T.columns.faced,
      cell: (r) => count(r.restarts),
      align: 'right',
    },
    { key: 'shots', header: T.columns.shots, cell: (r) => r.shots, align: 'right' },
    { key: 'goals', header: T.columns.goals, cell: (r) => r.goals, align: 'right' },
    {
      key: 'xg',
      header: T.columns.xg,
      cell: (r) => count(r.xg?.toFixed(1) ?? null),
      align: 'right',
    },
  ];
  const penalty = rowOf(card, side, 'penalty');
  const open = rowOf(card, side, 'open_play');
  const own = num((card.meta.own_goals as Row | undefined)?.[side]);
  let rest: string | null = null;
  if (kpi && penalty && open && own !== null) {
    const parts = [totalsOf(kpi), totalsOf(penalty), totalsOf(open)];
    rest = T.rest({
      penaltyShots: totalsOf(penalty).shots,
      penaltyGoals: totalsOf(penalty).goals,
      openGoals: totalsOf(open).goals,
      ownGoals: own,
      totalGoals: parts.reduce((a, p) => a + p.goals, own),
      totalXg: parts.some((p) => p.xg === null) ? null : parts.reduce((a, p) => a + (p.xg ?? 0), 0),
      side,
    });
  }
  return (
    <div data-testid={`set-piece-types-${side}`} className="min-w-0 space-y-2">
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.key}
        caption={T.tableCaption[side]}
        rowAttrs={(r) => (r.key === 'total' ? { 'data-total': true } : {})}
        className="[&_tr[data-total]]:font-semibold"
      />
      {rest && <p className="num text-sm text-chalk-2">{rest}</p>}
    </div>
  );
}

function PlayerName({ id, name, comp }: { id: number; name: string; comp: string }) {
  return (
    <Link
      href={`/players/${id}?comp=${encodeURIComponent(comp)}`}
      className="inline-flex min-h-11 items-center font-medium text-chalk underline-offset-2 hover:underline pointer-fine:min-h-0"
    >
      {name}
    </Link>
  );
}

function People({
  data,
  comp,
  filtered,
}: {
  data: TeamSetPieces;
  comp: string;
  filtered: boolean;
}) {
  const T = strings.teams.setPieces;
  return (
    <div className="space-y-3">
      {filtered && <p className="text-sm text-chalk-2">{T.coversAll}</p>}
      <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
        <section data-testid="set-piece-targets" className="min-w-0 space-y-2">
          <Heading>{T.targetsTitle}</Heading>
          {data.targets.length === 0 ? (
            <p className="text-sm text-chalk-2">{T.noTargets}</p>
          ) : (
            <>
              <p className="text-sm text-chalk-2">{T.targetsNote}</p>
              <ol className="divide-y divide-line text-sm">
                {data.targets.map((p) => (
                  <li
                    key={p.player_id}
                    className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5"
                  >
                    <PlayerName id={p.player_id} name={p.name} comp={comp} />
                    <span className="num text-chalk-2">{T.targetLine(p.shots, p.goals, p.xg)}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
        <section data-testid="set-piece-takers" className="min-w-0 space-y-2">
          <Heading>{T.takersTitle}</Heading>
          {data.takers.length === 0 ? (
            <p className="text-sm text-chalk-2">{T.noTakers}</p>
          ) : (
            <>
              <p className="text-sm text-chalk-2">{T.takersNote}</p>
              <ol className="divide-y divide-line text-sm">
                {data.takers.map((p) => (
                  <li key={p.player_id} className="py-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <PlayerName id={p.player_id} name={p.name} comp={comp} />
                      <span className="num text-chalk">{T.takerCounts(p)}</span>
                    </div>
                    {p.corners + p.free_kicks + p.long_throws > 0 && (
                      <p className="num text-chalk-2">{T.takerResult(p.shots, p.goals, p.xg)}</p>
                    )}
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

/**
 * The Set pieces card: how dangerous the team is, how it defends them, where the shots come from,
 * and who shoots and takes. Totals and ranks come with the dashboard card; the shot points and the
 * people are a request of their own, so a failure there leaves the summary and tables standing.
 */
export function SetPiecesCard({
  card,
  teamId,
  comp,
  dataVersion,
}: {
  card: Card;
  teamId: number;
  comp: string;
  dataVersion: string;
}) {
  const T = strings.teams.setPieces;
  const [filter, setFilter] = useState<SetPieceFilter>('all');
  const query = useQuery({
    queryKey: ['team-set-pieces', dataVersion, teamId, comp],
    queryFn: () => fetchTeamSetPieces(teamId, comp),
    staleTime: Infinity,
  });
  return (
    <div data-testid="set-pieces-card" className="space-y-6">
      <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
        {SIDES.map((side) => (
          <Summary key={side} card={card} side={side} />
        ))}
      </div>
      {query.data ? (
        <SetPieceMaps shots={query.data.shots} filter={filter} onFilter={setFilter} />
      ) : query.isError ? (
        <ErrorState title={T.errorTitle} onRetry={() => void query.refetch()} retryLabel={T.retry}>
          {T.errorBody}
        </ErrorState>
      ) : (
        <div role="status" aria-label={T.loading} className="grid gap-x-8 gap-y-6 md:grid-cols-2">
          <Skeleton className="aspect-[4/3] w-full" />
          <Skeleton className="aspect-[4/3] w-full" />
        </div>
      )}
      <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
        {SIDES.map((side) => (
          <TypeTable key={side} card={card} side={side} />
        ))}
      </div>
      {query.data && <People data={query.data} comp={comp} filtered={filter !== 'all'} />}
    </div>
  );
}
