/**
 * The words of the demo (components/demo). Each stop says why the thing matters, in two sentences
 * at most, and every figure and name comes from the script's facts. What Home needs before the
 * demo is asked for is in lib/strings.ts.
 */
import { ordinal, shortName } from '@scoutlens/shared';
import type { DemoFacts, DemoRoute, DemoStop, DuelFigure } from '@/components/demo/types';

export interface StopWords {
  title: string;
  body: string;
  /** In place of the body once the button has done its work. */
  after?: string;
  /** What else the page holds, once the stop's button has done its work. */
  explore?: string;
  /** Shown while the stop's page is on its way. */
  opening: string;
}

const rank = (n: string | number | undefined) => ordinal(Number(n));

const stops: Record<string, (f: DemoFacts) => StopWords> = {
  target: (f) => ({
    title: 'This is who you are replacing',
    body: `${f.name} is ${rank(f.interceptions)} percentile for interceptions and ${rank(f.recoveries)} for ball recoveries, among ${f.pool}. A percentile is the share of those players he does better than.`,
    explore: 'Open Pitch maps to see where he defends.',
    opening: 'Opening the profile',
  }),
  where: (f) => ({
    title: 'See where he wins it',
    body: `Open Pitch maps, then Defensive actions, to see where on the pitch ${f.name} wins the ball.`,
    after: `Every mark is one of ${f.name}’s defensive actions this season. Look how much of the pitch they cover.`,
    explore: 'Try the other maps: his shots, touches, passes and the chances he created.',
    opening: 'Opening the profile',
  }),
  move: (f) => ({
    title: 'Watch him win it',
    body: `${f.winner} reads a pass from ${f.loser}, and ${f.seconds} seconds later ${f.scorer} scores. Play the move, then guess the xG: how often a chance like that is scored.`,
    explore: 'Pick another goal or chance from this match’s list, or watch the full match.',
    opening: 'Opening the match',
  }),
  shortlist: (f) => ({
    title: 'Cut the league down',
    body: `Every player in the league is on the board. Find the ones who can do what ${f.name} does, one filter at a time.`,
    after: `Three midfielders are left beside ${f.name}. Their names stay covered until you have picked.`,
    explore: 'Once you have picked, you can run this same search on Home.',
    opening: 'Opening the board',
  }),
  pick: (f) => ({
    title: 'Blind pick',
    body: `Who replaces ${f.name}? Three midfielders, numbers only: no names, no clubs.`,
    opening: 'Opening the pick',
  }),
  compare: (f) => ({
    title: 'Head to head',
    body: `${f.pick} is ${f.similarity}% like ${f.name} in this data. Press Compare to put them on one radar, each ranked against players in his position.`,
    after: 'Both on one radar, each ranked against players in his position. Further out is better.',
    explore: 'Scroll down for every metric side by side and both players’ shot maps.',
    opening: 'Opening the similar players',
  }),
  met: (f) => ({
    title: 'The day he met Kanté',
    body: `${shortName({ name: String(f.pick) })} and ${f.name} both started this one. Who had the better game?`,
    explore: 'The whole match is behind this card: watch it, or scroll to the full-time figures.',
    opening: 'Opening the match',
  }),
  desk: (f) => ({
    title: 'Ask for the weakness',
    body: `Ask Scout Desk where ${f.pick} is weakest. Every figure in the answer is checked against the data.`,
    after: 'Every figure in this answer was checked against the data before you saw it.',
    explore: 'Try the other questions, or continue in Scout Desk to ask your own.',
    opening: 'Opening the profile',
  }),
  report: (f) => ({
    title: 'One page for the manager',
    body: `Open the report on ${f.pick}: what stands out, what to worry about and how sure the data is. It prints on one A4 page.`,
    after: 'What stands out, what to worry about and how sure the data is, on one A4 page.',
    explore: 'Scroll down for the figures behind each line, or save it as a PDF from the top.',
    opening: 'Opening the profile',
  }),
  finish: (f) => ({
    title: 'Full time',
    body: f.whatIf ? `If you had signed ${f.pick}.` : `You signed ${f.pick}.`,
    opening: 'Opening the result',
  }),
};

export const demoStrings = {
  question: {
    title: 'Welcome to ScoutLens',
    intro: 'Find football players, compare them, replay matches and ask questions in plain words.',
    why: 'Why 2015/16?',
    season: (size?: { matches: number; players: number }) =>
      `It is a full Premier League season that StatsBomb shares for free${
        size
          ? `: ${size.matches.toLocaleString('en-GB')} matches and ${size.players.toLocaleString('en-GB')} players`
          : ''
      }. It is the starting point, and more leagues and seasons are planned.`,
    job: 'What’s your job today?',
    hands: 'A hands-on demo on the real product.',
    /** To the half minute: a route is too long for a whole one to be near. */
    minutes: (seconds: number) => `About ${Math.round(seconds / 30) / 2} min`,
    bestWithSound: 'Best with sound',
    dismiss: 'No thanks, I’ll look around myself',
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
  press: 'Press this',
  doIt: 'Do it for me',
  back: 'Back',
  next: 'Next',
  skipStalled: 'Next stop',
  finish: 'Finish',
  close: 'Close the demo',
  lookAround: 'Look around',
  pill: { name: 'Demo put away', back: 'Back to the demo' },
  progress: (stop: number, of: number) => `${stop} of ${of}`,
  timeLeft: (seconds: number) =>
    seconds < 60 ? 'Under a minute left' : `About ${Math.round(seconds / 60)} min left`,
  stalled: 'This page has not loaded. Go on to the next stop, or close the demo.',
  stalledLast: 'This page has not loaded. Close the demo and try the page again.',
  sound: 'Stadium sound',
  met: {
    group: 'Who had the better game?',
    call: 'Your call',
    minutes: (n: number) => `${n} minutes`,
    figures: 'Their figures in this match',
    rows: {
      rating: 'Match rating',
      defensive: 'Tackles and interceptions won',
      headers: 'Aerial duels won',
      passPct: 'Pass accuracy',
      progressive: 'Progressive passes',
      counterpressures: 'Counterpressures',
    } satisfies Record<DuelFigure, string>,
    row: (label: string, first: string, a: string, second: string, b: string) =>
      `${label}: ${first} ${a}, ${second} ${b}`,
    verdict: (right: boolean, better: string, rating: string, other: string) =>
      `${right ? 'You called it' : 'The rating disagrees'}. ${better} had the better game: a match rating of ${rating} to ${other}.`,
    level: (rating: string) => `Nothing between them: both have a match rating of ${rating}.`,
    longer: (name: string, more: number, fewer: number) =>
      `Counts favour whoever played longer: here ${name}, ${more} minutes to ${fewer}.`,
  },
  guess: {
    label: 'Your xG guess',
    value: (n: number) => `${n}%`,
    lock: 'Lock it in',
    yours: (n: number) => `You said ${n}%`,
    real: (n: number) => `xG ${n}%`,
    verdict: (guess: number, xg: number, scorer: string | number) => {
      const off = Math.abs(guess - xg);
      const call =
        off <= 5 ? 'Spot on.' : guess > xg ? 'Harder than it looked.' : 'Better than you thought.';
      return `${call} A chance like this goes in ${xg} times in 100, and ${scorer} scored it.`;
    },
  },
  shortlist: {
    players: 'players',
    filters: (f: DemoFacts) => [
      `Central midfielders, ${f.minutes}+ minutes`,
      `${f.age} or younger`,
      `${rank(f.percentile)} percentile or better: interceptions and recoveries`,
    ],
    left: (n: number) => `${n} players left`,
    search: 'See the same search on Home',
  },
  pick: {
    letters: ['A', 'B', 'C'],
    player: (key: string) => `Player ${key}`,
    choose: (key: string) => `Pick ${key}`,
    likes: 'The data likes',
    warns: 'It warns',
    yours: 'Your pick',
    scale:
      'Rating is out of 100 and rank is among holding midfielders. Percentiles: higher is better.',
    picked: (name: string, team: string) => `You picked ${name} of ${team}.`,
  },
  full: {
    real: 'What really happened',
    notOurs: 'Not from ScoutLens data',
    source: (name: string) => `Source: ${name}`,
    youAgreed: 'Everton saw what you saw.',
    told: 'What ScoutLens told you about him',
    likes: 'It likes',
    warns: 'It warns',
    sure: 'How sure',
    noInjuries: 'ScoutLens cannot see injuries.',
    passed: 'The ones you passed on',
    whatIf: (name: string) => `What if you had picked ${name}?`,
    yourPick: (name: string) => `Back to your pick, ${name}`,
    card: 'Your result card',
    save: 'Save card',
    copy: 'Copy link',
    share: 'Share',
    linkedIn: 'Post on LinkedIn',
    contact: 'Work in football, or just crazy about it?',
    warmly:
      'If you work in the game, I’d love to hear what would help you. If you’re a football-mad fan like me, I want your ideas too: what’s missing, what’s wrong, what you’d use.',
    whatsapp: 'Message me on WhatsApp',
    message: (job: string) =>
      `Hi Yehia, I tried the ${job} demo on ScoutLens. Here’s what I think: `,
    builtBy: 'Built by Yehia Salem',
    portfolio: 'My portfolio',
    another: 'Try another job',
    explore: 'Explore ScoutLens',
  },
  result: {
    kicker: (job: string, title: string) => `${job}: ${title}`,
    picked: (target: string) => `My replacement for ${target}`,
    team: (team: string) => `${team} · rated among holding midfielders`,
    guess: (xg: number) => `My xG guess (xG ${xg}%)`,
    shared: (job: string, name: string) => `${job}’s pick: ${name}`,
    description: (target: string) =>
      `A blind pick to replace ${target}, with real Premier League data from 2015/16.`,
    alt: (name: string, team: string, guess?: number) =>
      `Result card: picked ${name} of ${team}${guess === undefined ? '' : `, guessed an xG of ${guess}%`}.`,
    tryIt: 'Try it yourself',
  },
};
