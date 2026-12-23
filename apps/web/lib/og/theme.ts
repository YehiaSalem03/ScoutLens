/**
 * The link-preview images always use the dark board. The image renderer (Satori) has no CSS
 * variables, so the colours are written out here; `og.test.ts` fails if they drift from the dark
 * tokens in app/theme.css.
 */
export const OG_SIZE = { width: 1200, height: 630 } as const;

export const OG_COLORS = {
  board: '#16211d',
  slate: '#1c2a25',
  slate2: '#23332d',
  chalk: '#e9eee8',
  chalk2: '#a8b6ae',
  line: '#3a4e46',
  lineStrong: '#6e8379',
  red: '#e95a57',
  blue: '#4d8ff5',
  yellow: '#be941c',
  neutral: '#a8b6ae',
  ink: '#10201a',
  night0: '#0b1411',
  night1: '#101c18',
  marker: '#f2c94c',
} as const;

/** The css custom property each colour is copied from, for the drift test. */
export const OG_TOKENS: Record<keyof typeof OG_COLORS, string> = {
  board: '--board',
  slate: '--slate',
  slate2: '--slate-2',
  chalk: '--chalk',
  chalk2: '--chalk-2',
  line: '--line',
  lineStrong: '--line-strong',
  red: '--magnet-red',
  blue: '--magnet-blue',
  yellow: '--magnet-yellow',
  neutral: '--magnet-neutral',
  ink: '--magnet-ink',
  night0: '--night-0',
  night1: '--night-1',
  marker: '--marker',
};

export const OG_FONT = 'Archivo';
