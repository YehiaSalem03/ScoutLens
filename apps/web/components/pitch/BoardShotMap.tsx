'use client';

import { cubicBezier } from 'motion/react';
import { useMemo } from 'react';
import { MagnetDrop } from '@/components/motion/MagnetDrop';
import { useAnimatedValues } from '@/components/motion/use-animated-values';
import { MagnetToken } from '@/components/ui/MagnetToken';
import { CHART_NEUTRAL, seriesColor } from '@/lib/chart-theme';
import { ease } from '@/lib/motion';
import { strings } from '@/lib/strings';
import { toSvg, viewBoxFor, type Crop } from './coords';
import { useMarks } from './marks';
import { Pitch, usePitch } from './Pitch';
import type { ShotPoint } from './parse';
import { shotRadius } from './ShotMap';

/** Where a player's shots are taken on average, in pitch yards; null when there are none. */
export function averageShotPosition(shots: readonly ShotPoint[]): { x: number; y: number } | null {
  if (shots.length === 0) return null;
  const sum = shots.reduce((a, s) => ({ x: a.x + s.x, y: a.y + s.y }), { x: 0, y: 0 });
  return { x: sum.x / shots.length, y: sum.y / shots.length };
}

/** How long the whole rain of shots takes, seconds. */
const RAIN_SECONDS = 1.2;
// Shares of the rain's time (0 to 1): the last shot starts landing at RAIN_START_SPAN, a mark
// takes LAND to land, and a goal's ring starts RING_AFTER later and spreads for RING_SPAN.
const RAIN_START_SPAN = 0.45;
const LAND = 0.2;
const RING_AFTER = 0.1;
const RING_SPAN = 0.45;

const settle = cubicBezier(...ease.out);
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
/** 0 to 1 as the rain's progress `p` (already eased) goes through the time window [from, to]. */
function within(p: number, from: number, to: number): number {
  const a = settle(from);
  const b = settle(to);
  return b > a ? clamp01((p - a) / (b - a)) : p >= b ? 1 : 0;
}

function Marks({
  shots,
  markProps,
  progress,
  playerNames,
  goalsOnTop,
}: {
  shots: readonly ShotPoint[];
  markProps: ReturnType<typeof useMarks>['markProps'];
  playerNames?: ReadonlyMap<string, string> | undefined;
  goalsOnTop: boolean;
  /** The rain, 0 (nothing landed) to 1 (all landed, the resting state). */
  progress: number;
}) {
  const { project } = usePitch();
  // The minute each shot lands in: the rain follows the match, first shot first.
  const start = useMemo(() => {
    const byMinute = shots
      .map((s, i) => ({ i, minute: s.minute }))
      .sort((a, b) => a.minute - b.minute || a.i - b.i);
    const out = new Map<number, number>();
    byMinute.forEach(({ i }, rank) =>
      out.set(i, (rank / Math.max(1, shots.length - 1)) * RAIN_START_SPAN),
    );
    return out;
  }, [shots]);
  // Big chances first, so a small mark is never buried under a bigger one.
  const layer = (s: ShotPoint) => (goalsOnTop && s.cls === 'goal' ? 1 : 0);
  const ordered = shots
    .map((s, i) => ({ s, i }))
    .sort((a, b) => layer(a.s) - layer(b.s) || (b.s.xg ?? 0) - (a.s.xg ?? 0));
  return (
    <g>
      {ordered.map(({ s, i }) => {
        const p = project(s.x, s.y);
        const goal = s.cls === 'goal';
        const detail = strings.pitch.shotTooltip({
          minute: s.minute,
          xg: s.xg,
          outcome: s.outcome,
          xgot: s.xgot,
          reasons: s.reasons,
          extra: s.bodyPart ? `, ${s.bodyPart.toLowerCase()}` : '',
        });
        const who = playerNames?.get(s.id);
        const text = who ? `${who}: ${detail}` : detail;
        const from = start.get(i) ?? 0;
        const landed = within(progress, from, from + LAND);
        const ring = within(progress, from + RING_AFTER, from + RING_AFTER + RING_SPAN);
        const r = shotRadius(s.xg);
        return (
          <g key={s.id}>
            <circle
              cx={p.x}
              cy={p.y}
              // A shot drops in a little large and settles; at rest it is exactly `r`.
              r={r * (1 + 0.8 * (1 - landed))}
              opacity={landed}
              fill={goal ? seriesColor(0) : 'none'}
              stroke={goal ? CHART_NEUTRAL.surface : CHART_NEUTRAL.axis}
              strokeWidth={0.35}
              className="outline-none hover:stroke-[0.7] focus-visible:stroke-[0.9]"
              {...markProps(i, p, text)}
            />
            {goal && ring > 0 && ring < 1 && (
              <circle
                aria-hidden="true"
                data-testid="goal-ring"
                cx={p.x}
                cy={p.y}
                r={r + 0.6 + 3 * ring}
                opacity={0.9 * (1 - ring)}
                fill="none"
                stroke="var(--handle)"
                strokeWidth={0.5}
                className="pointer-events-none"
              />
            )}
          </g>
        );
      })}
    </g>
  );
}

/**
 * The hero chart of a profile: the player's non-penalty shots on the attacking third of a chalk
 * pitch, goals filled and misses outlined, with his magnet at the average shot position. Pass
 * only non-penalty shots. The hidden table carries every shot for screen readers.
 *
 * A map of many players' shots passes its own `label`, `caption` and `playerNames`, and a `crop`
 * deep enough for every shot; left out, each keeps the profile's wording and view.
 */
export function BoardShotMap({
  shots,
  playerName,
  label: ownLabel,
  caption,
  crop = 'third',
  playerNames,
  goalsOnTop = false,
}: {
  shots: readonly ShotPoint[];
  /** Names the magnet; without it no magnet is drawn (a map with no one to stand for). */
  playerName?: string | undefined;
  /** What a screen reader hears for the map and its table. */
  label?: string | undefined;
  /** The note under the legend. */
  caption?: string | undefined;
  crop?: Crop | undefined;
  /** Who took each shot, by shot id: named in the mark's tooltip and the hidden table. */
  playerNames?: ReadonlyMap<string, string> | undefined;
  /** Draws every goal over the misses: on a crowded map the goals would be buried. */
  goalsOnTop?: boolean | undefined;
}) {
  const { tip, markProps, svgProps } = useMarks();
  // Shots rain in by minute once the map is on screen; the final value is the resting state.
  const { ref: rainRef, values } = useAnimatedValues([1], { duration: RAIN_SECONDS });
  const progress = values[0] ?? 1;
  const box = viewBoxFor('vertical', crop);
  const avg = averageShotPosition(shots);
  const at = avg && playerName ? toSvg(avg.x, avg.y, 'vertical') : null;
  const label = ownLabel ?? strings.profile.board.shotMapLabel(shots.length);
  const d = strings.pitch.dataTable;
  return (
    <figure className="space-y-3">
      <div className="relative" ref={rainRef as React.RefObject<HTMLDivElement>}>
        <Pitch
          label={label}
          orientation="vertical"
          crop={crop}
          tip={tip}
          svgProps={svgProps}
          className="max-w-none"
          svgClassName="rounded-ctl"
        >
          <Marks
            shots={shots}
            markProps={markProps}
            progress={progress}
            playerNames={playerNames}
            goalsOnTop={goalsOnTop}
          />
        </Pitch>
        {at && playerName && (
          <span
            data-testid="board-magnet"
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
            style={{
              left: `${((at.x - box.minX) / box.width) * 100}%`,
              top: `${((at.y - box.minY) / box.height) * 100}%`,
            }}
          >
            <MagnetDrop delay={0.2}>
              <MagnetToken
                name={playerName}
                tone="red"
                size="md"
                label={strings.profile.board.magnetLabel(playerName)}
              />
            </MagnetDrop>
          </span>
        )}
      </div>
      <figcaption className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-chalk-2">
        <span>
          <span aria-hidden="true" style={{ color: seriesColor(0) }}>
            ●
          </span>{' '}
          {strings.profile.board.legendGoal}
        </span>
        <span>
          <span aria-hidden="true">○</span> {strings.profile.board.legendMiss}
        </span>
        <span>
          {caption ??
            (playerName ? strings.profile.board.caption : strings.profile.board.captionPlain)}
        </span>
      </figcaption>
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              {playerNames && <th scope="col">{strings.teams.setPieces.player}</th>}
              <th scope="col">{d.minute}</th>
              <th scope="col">{d.outcome}</th>
              <th scope="col">{d.xg}</th>
            </tr>
          </thead>
          <tbody>
            {shots.map((s) => (
              <tr key={s.id}>
                {playerNames && <td>{playerNames.get(s.id)}</td>}
                <td>{s.minute}</td>
                <td>{s.outcome}</td>
                <td>{s.xg === null ? strings.profile.notAvailable : s.xg.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
