/**
 * Radar geometry shared by the on-page chart (components/pitch/Radar.tsx) and the link-preview
 * image (lib/og). Pure functions, no React: the preview renders in a different runtime and
 * cannot import a client component.
 */

/** Where the radar sits in its viewBox: the centre, and the radius of the 100th-percentile ring. */
export interface RadarFrame {
  cx: number;
  cy: number;
  radius: number;
}

/** The point at distance `r` from the centre on axis `index`; axis 0 points straight up. */
export function atRadius(
  frame: RadarFrame,
  index: number,
  count: number,
  r: number,
): { x: number; y: number } {
  const angle = (index / count) * 2 * Math.PI - Math.PI / 2;
  return { x: frame.cx + r * Math.cos(angle), y: frame.cy + r * Math.sin(angle) };
}

/** The point for a percentile (clamped to 0-100) on axis `index`. */
export function polar(
  frame: RadarFrame,
  index: number,
  count: number,
  value: number,
): { x: number; y: number } {
  return atRadius(frame, index, count, (Math.max(0, Math.min(100, value)) / 100) * frame.radius);
}

const LABEL_LINE_CHARS = 14;
const LABEL_MAX_LINES = 3;

/** Wraps an axis label onto up to three short lines; it is never cut off, so "Expected assists" stays whole. */
export function wrapAxisLabel(label: string, lineChars = LABEL_LINE_CHARS): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of label.split(/\s+/)) {
    if (line && `${line} ${word}`.length > lineChars) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= LABEL_MAX_LINES) return lines;
  return [...lines.slice(0, LABEL_MAX_LINES - 1), lines.slice(LABEL_MAX_LINES - 1).join(' ')];
}
