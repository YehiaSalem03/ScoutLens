/**
 * The season board's drawing on its own, with no client code, so Home can show it without taking
 * on the page's reveal.
 *
 * Design position: the server draws the finished board. On the case study page every moving part
 * (trail, start ring, magnet, name, hit ring, hit line, the cover over the second half, stamp) is
 * its own element with a `data-part`, and a `data-player` where it belongs to one, laid out at its
 * final place; the reveal only offsets them, and parts it alone needs rest at opacity 0. `still`
 * is the same board for a small picture: no reveal parts, names only, in larger type.
 */
import { shortName } from '@scoutlens/shared';
import type { CaseStudy, CaseStudyPlayer } from '@/lib/api';
import type { Orientation } from '@/components/pitch/coords';
import { cn } from '@/components/ui/cn';
import { initialsOf } from '@/components/ui/MagnetToken';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { seasonBoard, SEASON_FONT, type Point } from './geometry';
import { SWEEP } from './reveal-timeline';
import { seasonLabels, stillBoard, STILL_FONT, textWidth } from './season-labels';
import { landingOrder } from './story';

const B = caseStudyStrings.board;

export const detailOf = (p: CaseStudyPlayer): string =>
  `${B.before(p.rank, p.pool_size, p.position_group)} ${B.after(p.after.percentile, p.after.hit)}`;

/** A found player is a ScoutLens pick, so red; anyone else is a plain magnet. */
export const tone = (p: CaseStudyPlayer): string =>
  p.found ? 'var(--magnet-red)' : 'var(--magnet-neutral)';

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

/** Mown stripes and a floodlight on each half, as on Home's pitch. */
function Grass({
  width,
  height,
  id,
  flat,
}: {
  width: number;
  height: number;
  id: string;
  flat: boolean;
}) {
  const count = 12;
  const band = (flat ? width : height) / count;
  return (
    <g data-part="grass">
      {Array.from({ length: count / 2 }, (_, i) => (
        <rect
          key={i}
          x={flat ? 2 * i * band : 0}
          y={flat ? 0 : 2 * i * band}
          width={flat ? band : width}
          height={flat ? height : band}
          fill="var(--chalk)"
          opacity={0.05}
        />
      ))}
      {[0, 1].map((half) => (
        <rect
          key={half}
          x={flat ? (half * width) / 2 : 0}
          y={flat ? 0 : (half * height) / 2}
          width={flat ? width / 2 : width}
          height={flat ? height : height / 2}
          fill={`url(#${id})`}
        />
      ))}
    </g>
  );
}

/** The words on the page's board, stamps included. */
function fullBoard(study: CaseStudy, orientation: Orientation) {
  const board = seasonBoard(study, orientation);
  const labels = seasonLabels(
    board,
    study.players.map((p) => ({
      name: shortName({ name: p.player_name }),
      stamp: caseStudyStrings.stamps[p.label],
      hit: p.after.hit === true,
    })),
    orientation,
    { hitLine: B.hitLine, cut: B.cutLabel(study.picks_per_group) },
  );
  return { board, labels };
}

export function SeasonDrawing({
  study,
  orientation,
  still = false,
  label,
  className,
}: {
  study: CaseStudy;
  orientation: Orientation;
  /** The small picture; always the flat board. */
  still?: boolean;
  /** Read out instead of the page's summary of the board. */
  label?: string;
  className?: string;
}) {
  const { board, labels } = still ? stillBoard(study, B.hitLine) : fullBoard(study, orientation);
  const flat = orientation === 'horizontal';
  const { width, height, radius, hitRadius, hitLine, hitLabel } = board;
  const font = still ? STILL_FONT : SEASON_FONT[orientation];
  const cutWord = B.cutLabel(study.picks_per_group);
  const parts = board.magnets.map((spot, i) => ({
    spot,
    player: study.players[i]!,
    label: labels[i]!,
  }));
  const summary = B.summary(
    landingOrder(study.players).map((p) =>
      B.playerSummary(p.player_name, caseStudyStrings.stamps[p.label], detailOf(p)),
    ),
  );
  // Drawings share a page, so each names its own gradients.
  const id = still ? 'still' : orientation;
  const glow = `case-glow-${id}`;
  const gloss = `case-gloss-${id}`;
  const beam = `case-beam-${id}`;
  const half = flat ? width / 2 : height / 2;
  const halo = {
    stroke: 'var(--case-grass)',
    strokeWidth: 0.8,
    style: { paintOrder: 'stroke' },
  };
  const initials = radius * 0.7;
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
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label ?? summary}
      data-orientation={orientation}
      className={cn('case-board h-auto w-full', className)}
    >
      <defs>
        <radialGradient id={glow} cx="50%" cy="0%" r="80%">
          <stop offset="0%" style={{ stopColor: 'var(--floodlight)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--floodlight)', stopOpacity: 0 }} />
        </radialGradient>
        <radialGradient id={gloss} cx="40%" cy="28%" r="75%">
          <stop offset="0%" stopColor="#fff" stopOpacity={0.3} />
          <stop offset="55%" stopColor="#fff" stopOpacity={0} />
          <stop offset="100%" stopColor="#000" stopOpacity={0.2} />
        </radialGradient>
        {!still && (
          <linearGradient id={beam} x1="0" y1="0" x2={flat ? '1' : '0'} y2={flat ? '0' : '1'}>
            <stop offset="0%" style={{ stopColor: 'var(--floodlight)', stopOpacity: 0 }} />
            <stop offset="60%" style={{ stopColor: 'var(--floodlight)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--floodlight)', stopOpacity: 0 }} />
          </linearGradient>
        )}
      </defs>
      <rect x={0} y={0} width={width} height={height} rx={1.5} fill="var(--case-grass)" />
      <Grass width={width} height={height} id={glow} flat={flat} />
      <rect
        x={0.2}
        y={0.2}
        width={width - 0.4}
        height={height - 0.4}
        rx={1.5}
        fill="none"
        stroke="var(--line-strong)"
        strokeWidth={0.4}
      />
      <g fill="none" stroke="var(--line-strong)" strokeWidth={0.4}>
        <line data-part="halfway" {...board.halfway} />
        {!still && (
          <line data-part="halfway-dash" {...board.halfway} strokeDasharray="1.6 1.6" opacity={0} />
        )}
        <circle cx={board.centre.x} cy={board.centre.y} r={board.centre.radius} />
      </g>
      {!still && (
        <>
          <rect
            data-part="cover"
            x={flat ? half : 0}
            y={flat ? 0 : half}
            width={flat ? half : width}
            height={flat ? height : half}
            fill="var(--case-dark)"
            opacity={0}
          />
          <rect data-part="dim" width={width} height={height} fill="var(--night-0)" opacity={0} />
          <rect
            data-part="sweep"
            x={flat ? half : 0}
            y={flat ? 0 : half}
            width={flat ? SWEEP : width}
            height={flat ? height : SWEEP}
            fill={`url(#${beam})`}
            opacity={0}
          />
        </>
      )}
      <line
        data-part="hit-line"
        pathLength={1}
        {...hitLine}
        stroke="var(--magnet-yellow)"
        strokeWidth={flat ? 0.4 : 0.6}
      />
      <text
        data-part="hit-label"
        x={hitLabel.x}
        y={hitLabel.y}
        textAnchor={hitLabel.anchor}
        fontSize={font}
        fill="var(--chalk)"
      >
        {B.hitLine}
      </text>
      {parts.map(({ spot, player }) => {
        const start = towards(spot.before, spot.after, radius);
        const end = towards(spot.after, spot.before, radius);
        return (
          <g key={player.player_id} fill="none">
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
              <Initials
                at={spot.before}
                name={player.player_name}
                size={initials}
                fill="var(--chalk)"
              />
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
      })}
      {parts.map(({ spot, player, label }) => {
        const hit = player.after.hit === true;
        // A hit is a disc inside its yellow ring; together they take the room a hollow one does.
        const disc = hit ? hitRadius - 0.6 : radius;
        return (
          <g key={player.player_id}>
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
              {hit && (
                <circle cx={spot.after.x} cy={spot.after.y} r={disc} fill={`url(#${gloss})`} />
              )}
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
      })}
      {!still &&
        parts.map(({ spot, player }) => (
          <text
            key={player.player_id}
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
        ))}
    </svg>
  );
}
