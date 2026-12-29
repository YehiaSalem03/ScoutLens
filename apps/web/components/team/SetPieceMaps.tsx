'use client';

import { useMemo } from 'react';
import { BoardShotMap } from '@/components/pitch/BoardShotMap';
import { readShots } from '@/components/pitch/parse';
import { cn } from '@/components/ui/cn';
import type { SetPieceShot, TeamSetPieces } from '@/lib/api';
import { strings } from '@/lib/strings';

export const SET_PIECE_FILTERS = [
  'all',
  'corner',
  'free_kick',
  'direct_free_kick',
  'long_throw',
] as const;
export type SetPieceFilter = (typeof SET_PIECE_FILTERS)[number];

/**
 * The attacking half holds nearly every set-piece shot, but a direct free kick can come from
 * further out, and a mark drawn outside the view would vanish without saying so. A shot from behind
 * the half-way line (yards) shows the whole pitch; one just inside it still fits.
 */
const HALF_PITCH_LIMIT = 60;
const SIDES = ['for', 'against'] as const;
type Side = (typeof SIDES)[number];

function SideMap({
  side,
  shots,
  filter,
  crop,
}: {
  side: Side;
  shots: readonly SetPieceShot[];
  filter: SetPieceFilter;
  crop: 'attacking' | 'full';
}) {
  const T = strings.teams.setPieces;
  const points = useMemo(() => readShots(shots), [shots]);
  const names = useMemo(
    () => new Map(shots.flatMap((s) => (s.player ? [[s.event_id, s.player] as const] : []))),
    [shots],
  );
  const goals = shots.filter((s) => s.is_goal).length;
  const xg = shots.reduce<number | null>(
    (sum, s) => (s.xg === null ? sum : (sum ?? 0) + s.xg),
    null,
  );
  const summary = shots.length === 0 ? T.noShots[filter] : T.mapSummary(shots.length, goals, xg);
  return (
    <div
      data-testid={`set-piece-map-${side}`}
      {...(side === 'against' ? { 'data-demo': 'set-piece-against' } : {})}
      className="min-w-0 space-y-2"
    >
      <div>
        <p className="text-sm font-medium text-chalk">{T.mapTitle[side]}</p>
        <p className="num text-sm text-chalk-2">{summary}</p>
      </div>
      {/* A new filter is a new map: the shots land again and arrow keys start from the first. */}
      <BoardShotMap
        key={filter}
        shots={points}
        label={T.mapLabel(side, T.filters[filter], summary)}
        caption={T.mapCaption}
        crop={crop}
        playerNames={names}
        goalsOnTop
      />
    </div>
  );
}

/** The one filter and the two pitches it drives: shots the team took, and shots it faced. */
export function SetPieceMaps({
  shots,
  filter,
  onFilter,
}: {
  shots: TeamSetPieces['shots'];
  filter: SetPieceFilter;
  onFilter: (next: SetPieceFilter) => void;
}) {
  const T = strings.teams.setPieces;
  // Decided from every shot, so changing the filter never changes the view.
  const crop = [...shots.for, ...shots.against].some((s) => s.x < HALF_PITCH_LIMIT)
    ? 'full'
    : 'attacking';
  const shown = useMemo(() => {
    const only = (list: readonly SetPieceShot[]) =>
      filter === 'all' ? list : list.filter((s) => s.origin === filter);
    return { for: only(shots.for), against: only(shots.against) };
  }, [shots, filter]);
  return (
    <div
      className="space-y-3"
      data-demo="set-pieces-map"
      data-demo-done={filter === 'corner' ? '' : undefined}
    >
      <div role="group" aria-label={T.filterLabel} className="flex flex-wrap gap-2">
        {SET_PIECE_FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={f === filter}
            {...(f === 'corner' ? { 'data-demo': 'corner-filter' } : {})}
            onClick={() => onFilter(f)}
            className={cn(
              'min-h-11 min-w-11 rounded-token border px-3 text-sm text-chalk transition-colors duration-(--dur-1) pointer-fine:min-h-8',
              f === filter
                ? 'border-chalk bg-slate-2 font-semibold'
                : 'border-line-strong hover:bg-slate-2',
            )}
          >
            {T.filters[f]}
          </button>
        ))}
      </div>
      <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
        {SIDES.map((side) => (
          <SideMap key={side} side={side} shots={shown[side]} filter={filter} crop={crop} />
        ))}
      </div>
    </div>
  );
}
