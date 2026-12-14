import type { ReactNode } from 'react';

/**
 * One small glyph per kind of event, on lucide's 24 grid (2px round strokes) so it sits with the
 * rest of the icons. Hand-drawn rather than imported: a dozen library icons weigh more than this
 * whole file, and the feed needs only a few shapes. The event's name is always written beside it.
 */
const GLYPH: Record<string, ReactNode> = {
  shot: (
    <>
      <circle cx="12" cy="12" r="7" />
      <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
    </>
  ),
  goal: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4" fill="currentColor" />
    </>
  ),
  pass: <path d="M4 12h16M14 6l6 6-6 6" />,
  carry: <path d="M3 12h3M9 12h3M15 12h3M18 8l3 4-3 4" />,
  dribble: <path d="M3 17l5-10 5 10 5-10 3 6" />,
  duel: <path d="M5 5l14 14M19 5L5 19" />,
  defend: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />,
  foul: <path d="M5 21V4M5 4h12l-2 4 2 4H5" />,
  swap: <path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4" />,
  other: <circle cx="12" cy="12" r="4" />,
};

const KIND: Record<string, keyof typeof GLYPH> = {
  Shot: 'shot',
  Pass: 'pass',
  Carry: 'carry',
  Dribble: 'dribble',
  'Dribbled Past': 'dribble',
  Duel: 'duel',
  '50/50': 'duel',
  Pressure: 'duel',
  Clearance: 'defend',
  Block: 'defend',
  Interception: 'defend',
  'Ball Recovery': 'defend',
  'Goal Keeper': 'defend',
  'Foul Committed': 'foul',
  'Foul Won': 'foul',
  Offside: 'foul',
  Substitution: 'swap',
  'Player On': 'swap',
  'Player Off': 'swap',
};

/** The glyph for a raw StatsBomb event type; a goal is a goal, whatever the type said. */
export function EventIcon({
  type,
  outcome,
  className,
}: {
  type: string;
  outcome: string | null;
  className?: string;
}) {
  const kind = type === 'Shot' && outcome === 'Goal' ? 'goal' : (KIND[type] ?? 'other');
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      data-kind={kind}
    >
      {GLYPH[kind]}
    </svg>
  );
}
