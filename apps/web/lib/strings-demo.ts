/**
 * The words of the demo (components/demo). Each stop says why the thing matters, in two sentences
 * at most, and every figure and name comes from the script's facts. What Home needs before the
 * demo is asked for is in lib/strings.ts.
 */
import { ordinal } from '@scoutlens/shared';
import type { DemoFacts, DemoRoute, DemoStop } from '@/components/demo/types';

export interface StopWords {
  title: string;
  body: string;
  /** The label on the button to press. */
  press?: string;
  /** Shown while the stop's page is on its way. */
  opening: string;
}

const rank = (n: string | number | undefined) => ordinal(Number(n));

const stops: Record<string, (f: DemoFacts) => StopWords> = {
  target: (f) => ({
    title: 'This is who you are replacing',
    body: `${f.name} is ${rank(f.interceptions)} percentile for interceptions and ${rank(f.recoveries)} for ball recoveries, among ${f.pool}. A percentile is the share of those players he does better than.`,
    opening: 'Opening the profile',
  }),
  move: (f) => ({
    title: 'Watch him win it',
    body: `${f.winner} reads a pass from ${f.loser}, and ${f.seconds} seconds later ${f.scorer} scores. The chance had an xG of ${f.xg}%: that is how often a chance like this is scored.`,
    press: 'Play the move',
    opening: 'Opening the match',
  }),
  compare: (f) => ({
    title: 'Head to head',
    body: `${f.pick} is the closest match to ${f.name} in this data, ${f.similarity}% alike. Press Compare to put them on one radar, each ranked against players in his position.`,
    press: 'Press Compare',
    opening: 'Opening the similar players',
  }),
  desk: (f) => ({
    title: 'Ask for the weakness',
    body: `Ask Scout Desk where ${f.pick} is weakest. Every figure in the answer is checked against the data.`,
    press: 'Ask this',
    opening: 'Opening the profile',
  }),
  report: (f) => ({
    title: 'One page for the manager',
    body: `Open the report on ${f.pick}: what stands out, what to worry about and how sure the data is. It prints on one A4 page.`,
    press: 'Open the report',
    opening: 'Opening the profile',
  }),
};

export const demoStrings = {
  question: {
    title: 'What’s your job today?',
    intro: 'A hands-on demo with real Premier League data from 2015/16. About 4 minutes.',
    dismiss: 'Not now, just look around',
  },
  routes: {
    scout: {
      name: 'Scout',
      title: 'Find the next Kanté',
      line: () => 'Chelsea are taking N’Golo Kanté. Find the next one.',
    },
    analyst: {
      name: 'Analyst',
      title: 'Beat the champions',
      line: (f: DemoFacts) => `Leicester lost ${f.losses} times all season. Plan the next one.`,
    },
    fan: {
      name: 'Fan',
      title: 'Relive the title',
      line: () => 'Relive the title in its best goals.',
    },
  } satisfies Record<DemoRoute, { name: string; title: string; line: (f: DemoFacts) => string }>,
  stop: (stop: Pick<DemoStop, 'id' | 'facts'>): StopWords =>
    stops[stop.id]?.(stop.facts) ?? { title: '', body: '', opening: 'Opening the page' },
  /** The label on what has to be opened before the button shows. */
  open: 'Open this first',
  doIt: 'Do it for me',
  back: 'Back',
  next: 'Next',
  skipStalled: 'Next stop',
  finish: 'Finish',
  close: 'Close the demo',
  progress: (stop: number, of: number) => `${stop} of ${of}`,
  timeLeft: (seconds: number) =>
    seconds < 60 ? 'Under a minute left' : `About ${Math.round(seconds / 60)} min left`,
  stalled: 'This page has not loaded. Go on to the next stop, or close the demo.',
  stalledLast: 'This page has not loaded. Close the demo and try the page again.',
};
