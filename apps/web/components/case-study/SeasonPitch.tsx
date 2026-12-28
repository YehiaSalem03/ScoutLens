/** The board under the players: grass, markings, the reveal's lighting and the hit line. */
import { caseStudyStrings } from '@/lib/strings-case-study';
import type { SeasonBoard } from './geometry';
import { SWEEP } from './reveal-timeline';

/** The gradients of one drawing. */
export interface BoardPaint {
  glow: string;
  gloss: string;
  beam: string;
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

export function BoardDefs({
  paint: { glow, gloss, beam },
  flat,
  still,
}: {
  paint: BoardPaint;
  flat: boolean;
  still: boolean;
}) {
  return (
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
  );
}

export function SeasonPitch({
  board,
  paint: { glow, beam },
  flat,
  still,
  font,
}: {
  board: SeasonBoard;
  paint: BoardPaint;
  flat: boolean;
  still: boolean;
  font: number;
}) {
  const { width, height, hitLine, hitLabel } = board;
  const half = flat ? width / 2 : height / 2;
  return (
    <>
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
        {caseStudyStrings.board.hitLine}
      </text>
    </>
  );
}
