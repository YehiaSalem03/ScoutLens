/**
 * One player on the season board: where he started, where he ended and what names him. Each is
 * drawn in its own pass over all the players, so no trail runs over another player's magnet.
 */
import { shortName } from '@scoutlens/shared';
import type { CaseStudyPlayer } from '@/lib/api';
import { initialsOf } from '@/components/ui/MagnetToken';
import type { Point, SeasonBoard } from './geometry';
import { textWidth, type seasonLabels } from './season-labels';
import { halo, tone } from './season-parts';

type Spot = SeasonBoard['magnets'][number];
type Label = ReturnType<typeof seasonLabels>[number];

/** The point `by` units from `from` towards `to`, so a trail starts at a ring's edge. */
function towards(from: Point, to: Point, by: number): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return {
    x: from.x + ((to.x - from.x) * by) / length,
    y: from.y + ((to.y - from.y) * by) / length,
  };
}

/** Initials in the middle of a magnet, as on a MagnetToken. */
function Initials({
  at,
  name,
  size,
  fill,
}: {
  at: Point;
  name: string;
  size: number;
  fill: string;
}) {
  return (
    <text
      x={at.x}
      y={at.y + size * 0.35}
      textAnchor="middle"
      fontSize={size}
      fontWeight={600}
      fill={fill}
      stroke="none"
    >
      {initialsOf(name)}
    </text>
  );
}

/** The edge of the board's lift: the same soft drop as `--shadow-magnet`. */
function Shadow({ at, r }: { at: Point; r: number }) {
  return <circle cx={at.x} cy={at.y + r * 0.18} r={r} fill="#000" fillOpacity={0.35} />;
}

/** The trail from the start to the end, the ring left at the start and the cut mark. */
export function SeasonTrail({
  spot,
  player,
  radius,
  font,
  cutWord,
}: {
  spot: Spot;
  player: CaseStudyPlayer;
  radius: number;
  font: number;
  cutWord: string;
}) {
  const initials = radius * 0.7;
  const start = towards(spot.before, spot.after, radius);
  const end = towards(spot.after, spot.before, radius);
  return (
    <g fill="none">
      <line
        data-part="trail"
        data-player={player.key}
        pathLength={1}
        x1={start.x}
        y1={start.y}
        x2={end.x}
        y2={end.y}
        stroke="var(--chalk-2)"
        strokeWidth={0.3}
        strokeLinecap="round"
        opacity={0.7}
      />
      <g data-part="start-ring" data-player={player.key} opacity={0.55}>
        <circle
          cx={spot.before.x}
          cy={spot.before.y}
          r={radius - 0.25}
          fill="var(--case-grass)"
          stroke={tone(player)}
          strokeWidth={0.5}
        />
        <Initials at={spot.before} name={player.player_name} size={initials} fill="var(--chalk)" />
      </g>
      {spot.cut && (
        <line
          data-part="cut"
          data-player={player.key}
          {...spot.cut}
          stroke="var(--chalk)"
          strokeWidth={0.6}
        />
      )}
      {spot.cutLabel && (
        <text
          data-part="cut-label"
          data-player={player.key}
          x={spot.cutLabel.x}
          y={spot.cutLabel.y}
          textAnchor={spot.cutLabel.anchor}
          fontSize={font}
          fill="var(--chalk-2)"
          {...halo}
        >
          {cutWord}
        </text>
      )}
    </g>
  );
}

export function SeasonMagnet({
  spot,
  player,
  label,
  radius,
  hitRadius,
  font,
  gloss,
  still,
}: {
  spot: Spot;
  player: CaseStudyPlayer;
  label: Label;
  radius: number;
  hitRadius: number;
  font: number;
  gloss: string;
  still: boolean;
}) {
  const initials = radius * 0.7;
  const hit = player.after.hit === true;
  // A hit is a disc inside its yellow ring; together they take the room a hollow one does.
  const disc = hit ? hitRadius - 0.6 : radius;
  return (
    <g>
      {hit && (
        <circle
          data-part="ring"
          data-player={player.key}
          cx={spot.after.x}
          cy={spot.after.y}
          r={hitRadius - 0.3}
          fill="none"
          stroke="var(--magnet-yellow)"
          strokeWidth={0.6}
        />
      )}
      <g data-part="magnet" data-player={player.key}>
        <g data-part="shadow" data-player={player.key}>
          <Shadow at={spot.after} r={disc} />
        </g>
        <circle
          cx={spot.after.x}
          cy={spot.after.y}
          r={hit ? disc : disc - 0.4}
          fill={hit ? tone(player) : 'var(--case-grass)'}
          stroke={hit ? 'none' : tone(player)}
          strokeWidth={0.8}
        />
        {hit && <circle cx={spot.after.x} cy={spot.after.y} r={disc} fill={`url(#${gloss})`} />}
        <Initials
          at={spot.after}
          name={player.player_name}
          size={initials}
          fill={hit ? 'var(--magnet-ink)' : 'var(--chalk)'}
        />
        {!hit && !still && (
          // Until the reveal lands him, nobody is known to be a miss.
          <g data-part="solid" data-player={player.key} opacity={0}>
            <circle cx={spot.after.x} cy={spot.after.y} r={disc} fill={tone(player)} />
            <circle cx={spot.after.x} cy={spot.after.y} r={disc} fill={`url(#${gloss})`} />
            <Initials
              at={spot.after}
              name={player.player_name}
              size={initials}
              fill="var(--magnet-ink)"
            />
          </g>
        )}
      </g>
      <text
        data-part="name"
        data-player={player.key}
        x={label.x}
        y={label.nameY}
        textAnchor={label.anchor}
        fontSize={font}
        fontWeight={600}
        fill="var(--chalk)"
        {...halo}
      >
        {shortName({ name: player.player_name })}
      </text>
      {!still && (
        <text
          data-part="stamp"
          data-player={player.key}
          textAnchor={label.anchor}
          fontSize={font}
          fill="var(--chalk)"
          {...halo}
        >
          {label.stamp.map((row, i) => (
            <tspan key={i} x={label.x} y={row.y}>
              {i > 0 && ' '}
              {row.text}
            </tspan>
          ))}
        </text>
      )}
    </g>
  );
}

/** The name a magnet carries while it stands at its start, for the reveal. */
export function StartName({
  spot,
  player,
  radius,
  font,
  width,
  height,
  flat,
}: {
  spot: Spot;
  player: CaseStudyPlayer;
  radius: number;
  font: number;
  width: number;
  height: number;
  flat: boolean;
}) {
  /**
   * The name a magnet carries while it stands at its start. Flat it goes under the magnet;
   * upright the cut mark is under there, so it goes beside, on whichever side has room.
   */
  const startName = (at: Point, name: string) => {
    const reach = textWidth(name, font) / 2;
    if (flat)
      return {
        x: Math.min(width - reach - 0.8, Math.max(reach + 0.8, at.x)),
        y: Math.min(height - 0.6, at.y + radius + font * 1.15),
        textAnchor: 'middle' as const,
      };
    const out = radius + 1.2;
    const left = at.x - out - 2 * reach >= 0.8;
    return {
      x: left ? at.x - out : at.x + out,
      y: at.y + font * 0.35,
      textAnchor: left ? ('end' as const) : ('start' as const),
    };
  };
  return (
    <text
      data-part="start-name"
      data-player={player.key}
      {...startName(spot.before, shortName({ name: player.player_name }))}
      fontSize={font}
      fontWeight={600}
      fill="var(--chalk)"
      opacity={0}
      {...halo}
    >
      {shortName({ name: player.player_name })}
    </text>
  );
}
