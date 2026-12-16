/**
 * The percentile radar for the player link preview. The geometry is the page radar's
 * (lib/charts/radar-geometry); only the drawing differs: inline colours, and the axis names are
 * positioned text because Satori does not render text inside an SVG.
 */
import { atRadius, polar, wrapAxisLabel, type RadarFrame } from '@/lib/charts/radar-geometry';
import { OG_COLORS, OG_FONT } from './theme';

const RINGS = [25, 50, 75, 100] as const;
const LABEL_WIDTH = 150;
const LABEL_FONT = 17;
const LABEL_LINE = LABEL_FONT * 1.15;
const LABEL_CHARS = 16;

export interface OgRadarLabel {
  left: number;
  top: number;
  align: 'left' | 'right' | 'center';
  lines: string[];
}

export interface OgRadarLayout {
  width: number;
  height: number;
  frame: RadarFrame;
  rings: number[];
  spokes: { x: number; y: number }[];
  polygon: string;
  dots: { x: number; y: number }[];
  labels: OgRadarLabel[];
}

/** Everything the drawing needs, as plain numbers, so it can be tested without rendering. */
export function ogRadarLayout(
  axes: readonly string[],
  values: readonly (number | null)[],
  width: number,
  height: number,
): OgRadarLayout {
  const n = axes.length;
  // Room for a label column at each side and two label lines above and below.
  const radius = Math.min(width / 2 - LABEL_WIDTH - 16, height / 2 - 3 * LABEL_LINE);
  const frame: RadarFrame = { cx: width / 2, cy: height / 2, radius };
  const dots = axes.map((_, i) => polar(frame, i, n, values[i] ?? 0));
  const labels = axes.map((axis, i): OgRadarLabel => {
    const at = atRadius(frame, i, n, frame.radius + 16);
    const align = at.x < frame.cx - 4 ? 'right' : at.x > frame.cx + 4 ? 'left' : 'center';
    const lines = wrapAxisLabel(axis, LABEL_CHARS);
    const left =
      align === 'right' ? at.x - LABEL_WIDTH : align === 'left' ? at.x : at.x - LABEL_WIDTH / 2;
    return { left, top: at.y - (lines.length * LABEL_LINE) / 2, align, lines };
  });
  return {
    width,
    height,
    frame,
    rings: RINGS.map((r) => (r / 100) * frame.radius),
    spokes: axes.map((_, i) => polar(frame, i, n, 100)),
    polygon: dots.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
    dots,
    labels,
  };
}

export function OgRadar({
  axes,
  values,
  width,
  height,
}: {
  axes: readonly string[];
  values: readonly (number | null)[];
  width: number;
  height: number;
}) {
  const L = ogRadarLayout(axes, values, width, height);
  return (
    <div style={{ display: 'flex', position: 'relative', width, height }}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: 'absolute', left: 0, top: 0 }}
      >
        {L.rings.map((r, i) => (
          <circle
            key={r}
            cx={L.frame.cx}
            cy={L.frame.cy}
            r={r}
            fill="none"
            stroke={i === 1 ? OG_COLORS.lineStrong : OG_COLORS.line}
            strokeWidth={i === 1 ? 1.5 : 1}
          />
        ))}
        {L.spokes.map((p, i) => (
          <line
            key={i}
            x1={L.frame.cx}
            y1={L.frame.cy}
            x2={p.x}
            y2={p.y}
            stroke={OG_COLORS.line}
            strokeWidth={1}
          />
        ))}
        <polygon
          points={L.polygon}
          fill={OG_COLORS.red}
          fillOpacity={0.25}
          stroke={OG_COLORS.red}
          strokeWidth={3}
        />
        {L.dots.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={5}
            fill={OG_COLORS.red}
            stroke={OG_COLORS.slate}
            strokeWidth={1.5}
          />
        ))}
      </svg>
      {L.labels.map((l, i) => (
        <div
          key={i}
          style={{
            position: 'absolute',
            left: l.left,
            top: l.top,
            width: LABEL_WIDTH,
            display: 'flex',
            flexDirection: 'column',
            alignItems:
              l.align === 'right' ? 'flex-end' : l.align === 'left' ? 'flex-start' : 'center',
            fontFamily: OG_FONT,
            fontSize: LABEL_FONT,
            lineHeight: 1.15,
            color: OG_COLORS.chalk2,
          }}
        >
          {l.lines.map((line) => (
            <div key={line} style={{ display: 'flex' }}>
              {line}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
