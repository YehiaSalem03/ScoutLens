'use client';

import './board.css';
import { MagnetToken } from '@/components/ui/MagnetToken';
import { CHART_NEUTRAL, seriesColor } from '@/lib/chart-theme';
import { strings } from '@/lib/strings';
import { toSvg, viewBoxFor } from './coords';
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

function Marks({
  shots,
  markProps,
}: {
  shots: readonly ShotPoint[];
  markProps: ReturnType<typeof useMarks>['markProps'];
}) {
  const { project } = usePitch();
  // Big chances first, so a small mark is never buried under a bigger one.
  const ordered = shots.map((s, i) => ({ s, i })).sort((a, b) => (b.s.xg ?? 0) - (a.s.xg ?? 0));
  return (
    <g>
      {ordered.map(({ s, i }) => {
        const p = project(s.x, s.y);
        const goal = s.cls === 'goal';
        const text = strings.pitch.shotTooltip({
          minute: s.minute,
          xg: s.xg,
          outcome: s.outcome,
          xgot: s.xgot,
          reasons: s.reasons,
          extra: s.bodyPart ? `, ${s.bodyPart.toLowerCase()}` : '',
        });
        return (
          <circle
            key={s.id}
            cx={p.x}
            cy={p.y}
            r={shotRadius(s.xg)}
            fill={goal ? seriesColor(0) : 'none'}
            stroke={goal ? CHART_NEUTRAL.surface : CHART_NEUTRAL.axis}
            strokeWidth={0.35}
            className="outline-none hover:stroke-[0.7] focus-visible:stroke-[0.9]"
            {...markProps(i, p, text)}
          />
        );
      })}
    </g>
  );
}

/**
 * The hero chart of a profile: the player's non-penalty shots on the attacking third of a chalk
 * pitch, goals filled and misses outlined, with his magnet at the average shot position. Pass
 * only non-penalty shots. The hidden table carries every shot for screen readers.
 */
export function BoardShotMap({
  shots,
  playerName,
}: {
  shots: readonly ShotPoint[];
  /** Names the magnet; without it no magnet is drawn (a map with no one to stand for). */
  playerName?: string | undefined;
}) {
  const { tip, markProps, svgProps } = useMarks();
  const box = viewBoxFor('vertical', 'third');
  const avg = averageShotPosition(shots);
  const at = avg && playerName ? toSvg(avg.x, avg.y, 'vertical') : null;
  const label = strings.profile.board.shotMapLabel(shots.length);
  const d = strings.pitch.dataTable;
  return (
    <figure className="space-y-3">
      <div className="relative">
        <Pitch
          label={label}
          orientation="vertical"
          crop="third"
          tip={tip}
          svgProps={svgProps}
          className="max-w-none"
          svgClassName="rounded-ctl"
        >
          <Marks shots={shots} markProps={markProps} />
        </Pitch>
        {at && playerName && (
          <span
            data-testid="board-magnet"
            className="board-magnet pointer-events-none absolute"
            style={{
              left: `${((at.x - box.minX) / box.width) * 100}%`,
              top: `${((at.y - box.minY) / box.height) * 100}%`,
            }}
          >
            <MagnetToken
              name={playerName}
              tone="red"
              size="md"
              label={strings.profile.board.magnetLabel(playerName)}
            />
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
          {playerName ? strings.profile.board.caption : strings.profile.board.captionPlain}
        </span>
      </figcaption>
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{d.minute}</th>
              <th scope="col">{d.outcome}</th>
              <th scope="col">{d.xg}</th>
            </tr>
          </thead>
          <tbody>
            {shots.map((s) => (
              <tr key={s.id}>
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
