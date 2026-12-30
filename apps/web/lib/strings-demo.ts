/**
 * The words of the demo (components/demo). Each stop says why the thing matters, in two sentences
 * at most, and every figure and name comes from the script's facts. What Home needs before the
 * demo is asked for is in lib/strings.ts.
 */
import { ordinal, shortName } from '@scoutlens/shared';
import type {
  DemoFacts,
  DemoMark,
  DemoRoute,
  DemoStop,
  DuelFigure,
  MarkFigure,
  PlanId,
  SideId,
  TeamFigure,
} from '@/components/demo/types';
import { NEXT_SEASON } from '@/lib/demo/real-life';
import { strings } from '@/lib/strings';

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

const anotherMoment =
  'Pick another goal or chance from this match’s list, or watch the full match.';
const passWord = (n: string | number | undefined) =>
  Number(n) === 1 ? 'one pass' : `${['no', 'one', 'two', 'three'][Number(n)] ?? n} passes`;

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
  points: (f) => ({
    title: 'How good were they?',
    body: `They won the title with ${f.points} points. Expected points are what a side would usually take from the chances in its matches: how many were theirs worth?`,
    explore: 'Scroll down for their points match by match, or open Insights for how they play.',
    opening: 'Opening the champions',
  }),
  style: (f) => ({
    title: 'They do not want the ball',
    body: `${rank(f.directness)} of ${f.of} for going straight at goal, but ${rank(f.tilt)} for field tilt, their share of the passing near either goal. And only ${rank(f.pressing)} for pressing.`,
    explore: 'Scroll down for their pressing, their set pieces and the recommended actions.',
    opening: 'Opening how they play',
  }),
  weapon: (f) => ({
    title: 'This is what you must stop',
    body: `${f.scorer} at ${f.opponent}: from winning the ball to the net in ${f.seconds} seconds. Play the move.`,
    after: `${f.metres} m in ${f.seconds} seconds. Lose the ball with your defence high up and this is what comes back.`,
    explore: 'Pick another goal from this match’s list, or watch the full match.',
    opening: 'Opening the match',
  }),
  mark: () => ({
    title: 'Who do you mark?',
    body: 'Your best defender can take one man out of the game. Choose him.',
    after: 'No wrong answer: whoever you mark, the other two are still on the pitch.',
    opening: 'Opening their best three',
  }),
  plan: (f) => ({
    title: 'Where do you hurt them?',
    body: 'Three plans, with the evidence face down. Choose one, then all three turn over.',
    after: `Corners have the strongest evidence: ${rank(f.rank)} of ${f.of} for the chances they gave up from them, likely ${rank(f.lo)} to ${rank(f.hi)}.`,
    opening: 'Opening the plans',
  }),
  corners: (f) => ({
    title: 'See where corners hurt them',
    body: 'Under Set pieces, press Corners to see every shot they gave up from one.',
    after: `${f.shots} shots from the ${f.faced} corners they faced, and ${f.goals} went in. Look at the pitch headed ${strings.teams.setPieces.mapTitle.against}.`,
    explore: 'The tables under the pitches count every kind of set piece, for them and against.',
    opening: 'Opening their set pieces',
  }),
  proof: (f) => ({
    title: 'Someone did beat them',
    body: `${f.home} ${f.homeScore}-${f.awayScore} ${f.away}: ${f.first}’s free kick, ${f.scorer}’s finish, in the ${rank(f.minute)} minute. Play the move.`,
    after: `A set piece, in the ${rank(f.minute)} minute. Keep that in your plan.`,
    explore: 'The list holds the other goals and big chances of that match.',
    opening: 'Opening the match',
  }),
  how: (f) => ({
    title: `${f.winner} beat them. How?`,
    body: `${f.scorer}’s goal came very late. So who had the better chances?`,
    explore:
      'The match is behind this card: watch another moment, or scroll to what else it holds.',
    opening: 'Opening the match',
  }),
  ask: () => ({
    title: 'Ask for the weak spot',
    body: 'Scout Desk answers questions about the page you are on. Ask it this one, and every figure comes checked against the data.',
    after: 'Every figure in this answer was checked against the data before you saw it.',
    explore: 'The speech bubble at the top of the page opens Scout Desk for your own questions.',
    opening: 'Opening their page',
  }),
  vote: (f) => ({
    title: 'Skill or luck?',
    body: `${f.team} won with ${f.points} points. Their chances were usually worth ${f.xpts}. Skill, or luck?`,
    after: 'Noted. At full time you hear both sides.',
    opening: 'Opening the champions',
  }),
  record: (f) => ({
    title: 'Eleven games running',
    body: `${f.first} to ${f.scorer}: ${f.metres} m in ${f.seconds} seconds, with ${passWord(f.passes)}. Play the move.`,
    after: `It started with a ${f.opponent} corner: ${f.first} caught it, and they were away.`,
    explore: anotherMoment,
    opening: 'Opening the match',
  }),
  fastest: () => ({
    title: 'Who was quickest?',
    body: 'Four famous strikers. Who was quickest running with the ball? Pick one.',
    opening: 'Opening the race',
  }),
  volley: (f) => ({
    title: 'The volley',
    body: `${f.scorer} against ${f.opponent}, from ${f.passer}’s pass. Play it, then guess the xG: how often that’s scored.`,
    explore: anotherMoment,
    opening: 'Opening the match',
  }),
  mahrez: (f) => ({
    title: `${f.name} beat his chances`,
    body: `${f.name} scored ${f.goals} goals without penalties, from chances worth ${f.npxg}. Press Pitch maps.`,
    after: 'A bigger mark is a better chance. Look how small some of his goals are.',
    explore:
      'Try the other maps: his passes, the chances he created and where he touched the ball.',
    opening: 'Opening his profile',
  }),
  race: () => ({
    title: 'The title race',
    body: 'The top five, match by match. Leicester are the yellow one.',
    opening: 'Opening the title race',
  }),
  'season-ask': () => ({
    title: 'Ask about the season',
    body: 'Ask Scout Desk about the season. It checks every figure against the data.',
    after: 'Every figure in this answer was checked against the data before you saw it.',
    explore: 'The speech bubble at the top of the page opens Scout Desk for your own questions.',
    opening: 'Opening their page',
  }),
  seasons: () => ({
    title: 'Play it 1,000 times',
    body: 'Every match drawn again from the chances both sides made. How many titles do Leicester win?',
    after: 'Every match drawn again from the chances both sides made.',
    opening: 'Opening the season',
  }),
  club: () => ({
    title: 'And your club?',
    body: 'Pick yours and turn over its season.',
    opening: 'Opening the clubs',
  }),
  champions: (f) => ({
    title: 'Full time',
    body: f.whatIf ? `The case for ${f.side}.` : `You voted ${f.side}.`,
    opening: 'Opening both sides',
  }),
  gameplan: (f) => ({
    title: 'Full time',
    body: f.whatIf ? `If you had chosen: ${f.plan}.` : `Your plan: ${f.plan}.`,
    opening: 'Opening your game plan',
  }),
};

interface PlanWords {
  title: string;
  /** The title as short as the switch at full time needs it. */
  short: string;
  idea: string;
  likes: (f: DemoFacts) => string;
  warns: (f: DemoFacts) => string;
  verdict: string;
  numbers: (f: DemoFacts) => { value: string; label: string }[];
  advice: string;
  sure: (f: DemoFacts) => string;
}

const plans: Record<PlanId, PlanWords> = {
  press: {
    title: 'Press them high',
    short: 'Press high',
    idea: 'Win it back before they can break.',
    likes: (f) =>
      `They see little of the ball near goal: ${rank(f.tilt)} of ${f.of} for field tilt.`,
    warns: (f) =>
      `They play over a press: ${rank(f.directness)} of ${f.of} for going straight at goal.`,
    verdict: 'The risky one',
    numbers: (f) => [
      { value: rank(f.tilt), label: 'for field tilt' },
      { value: rank(f.pressing), label: 'for pressing' },
      { value: rank(f.directness), label: 'for going straight at goal' },
    ],
    advice:
      'You would have the ball, and they would not mind. One pass over your press and their runners are away.',
    sure: (f) => `These are places among ${f.of} teams over a season, not how one match will go.`,
  },
  backs: {
    title: 'Run at their centre-backs',
    short: 'Centre-backs',
    idea: 'Take on the two in the middle.',
    likes: (f) => `Centre-back is their lowest rated position: ${f.backs} out of 100.`,
    warns: (f) => `Lowest is not weak: they let in ${f.ga} goals from chances worth ${f.xga}.`,
    verdict: 'The thinnest case',
    numbers: (f) => [
      { value: String(f.backs), label: 'centre-back rating, out of 100' },
      { value: String(f.ga), label: 'goals conceded' },
      { value: String(f.xga), label: 'xG conceded' },
    ],
    advice:
      'It is the lowest mark in their team, and still a middling one. Do not build the whole week on it.',
    sure: () =>
      'A position’s rating is a summary of its players’ figures, not a test against yours.',
  },
  corners: {
    title: 'Win corners',
    short: 'Corners',
    idea: 'Make them defend set pieces.',
    likes: (f) => `They came ${rank(f.rank)} of ${f.of} at stopping chances from corners.`,
    warns: (f) =>
      f.breaker
        ? `Leave men back: ${f.breaker} scored ${f.breakSeconds} seconds after a ${f.breakFrom} corner.`
        : `Chances are not goals: only ${f.goals} of those ${f.shots} shots went in.`,
    verdict: 'The strongest of the three',
    numbers: (f) => [
      { value: rank(f.rank), label: 'at stopping chances from corners' },
      { value: String(f.shots), label: 'shots given up from corners' },
      { value: String(f.goals), label: 'goals from them' },
    ],
    advice:
      'Force corners and send your tall players up. Leave enough back, because they break fast from anywhere.',
    sure: (f) => `From ${f.faced} corners in one season, so read it as a lean, not a promise.`,
  },
};

interface SideWords {
  name: string;
  verdict: string;
  numbers: (f: DemoFacts) => { value: string; label: string }[];
  text: (f: DemoFacts) => string;
  /** What this side does not answer. */
  open: (f: DemoFacts) => string;
}

const sides: Record<SideId, SideWords> = {
  skill: {
    name: 'Skill',
    verdict: 'The case for skill',
    numbers: (f) => [
      { value: rank(f.xgRank), label: 'for chances created (xG)' },
      { value: rank(f.qualityRank), label: 'for chance quality (xG a shot)' },
      { value: rank(f.directRank), label: 'for going straight at goal' },
    ],
    text: (f) =>
      `They made plenty of good chances while ${rank(f.tilt)} of ${f.of} for their share of the passing near goal. Win it, break fast, finish: that is a way of playing.`,
    open: (f) => `It does not explain all ${f.over} points above what their chances were worth.`,
  },
  luck: {
    name: 'Luck',
    verdict: 'The case for luck',
    numbers: (f) => [
      { value: `+${f.over}`, label: 'points more than their chances were worth' },
      f.titles === undefined
        ? { value: rank(f.xptsRank), label: 'on expected points' }
        : { value: String(f.titles), label: 'titles when the season is played 1,000 times' },
      {
        value: String(NEXT_SEASON.points),
        label: `points the next season, ${ordinal(NEXT_SEASON.place)}. Not from ScoutLens data`,
      },
    ],
    text: (f) =>
      `They let in about ${f.saved} goals fewer than the chances against them were worth. Good goalkeeping is part of that, but so are opponents’ misses, and those are hard to count on twice.`,
    open: (f) => `They still made the chances: ${rank(f.xgRank)} of ${f.of} for creating them.`,
  },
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
      line: () => 'Relive the title, then play the season 1,000 times.',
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
    choose: 'Pick him',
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
  points: {
    label: 'Your guess, in points',
    value: (n: number) => `${n} points`,
    yours: (n: number) => `You said ${n}`,
    real: (n: number) => `Chances: ${n}`,
    verdict: (guess: number, answer: number, f: DemoFacts) => {
      const call =
        Math.abs(guess - answer) <= 3
          ? 'Spot on.'
          : guess > answer
            ? 'Fewer than you thought.'
            : 'More than you thought.';
      return `${call} Their chances were worth about ${answer} points, the ${rank(f.xptsRank)} most in the league.`;
    },
  },
  mark: {
    group: 'Who do you mark?',
    choose: 'Mark him',
    chosen: 'Your man',
    figures: 'What each of them does for Leicester',
    rows: {
      goals: 'Goals, penalties aside',
      chances: 'Chances created',
      threat: 'Threat added',
      balls: 'Loose balls won',
      speed: 'Speed on the ball, percentile',
      share: 'Share of chances he was in',
    } satisfies Record<MarkFigure, string>,
    written: (figure: MarkFigure, value: number) =>
      figure === 'speed'
        ? ordinal(value)
        : figure === 'share'
          ? `${value}%`
          : figure === 'threat'
            ? value.toFixed(1)
            : String(value),
    row: (label: string, values: readonly string[]) => `${label}: ${values.join(', ')}`,
    scale:
      'Threat added is how much his passes and runs raised the chance of a goal. Speed is ranked among players in his position.',
    claim: ({ name, claim }: DemoMark) =>
      claim?.kind === 'scorer'
        ? `${name} scored ${claim.value} of their ${claim.of} goals.`
        : claim?.kind === 'creator'
          ? `${name} set up ${claim.value} goals, the most in their side.`
          : claim?.kind === 'winner'
            ? `${name} won more loose balls than anyone in the league.`
            : '',
    verdict: (name: string, claim: string) =>
      `You are marking ${name}. ${claim} The other two are still free.`,
  },
  plans,
  plan: {
    strongest: 'Strongest evidence',
    choose: (short: string, title: string) => `${short}: ${title}`,
    yours: 'Your plan',
    likes: 'The data likes',
    warns: 'It warns',
    chosen: (title: string) => `You chose: ${title}.`,
  },
  how: {
    group: 'Who had the better chances?',
    choose: 'Pick them',
    call: 'Your call',
    figures: 'Both teams’ figures in this match',
    rows: {
      possession: strings.replay.fullTime.rows.possession,
      shots: strings.replay.fullTime.rows.shots,
      xg: strings.replay.fullTime.rows.xg,
      corners: strings.replay.fullTime.rows.corners,
      passPct: strings.replay.fullTime.rows.passPct,
      defensive: strings.replay.fullTime.rows.defensive,
    } satisfies Record<TeamFigure, string>,
    verdict: (right: boolean, better: string, a: string, b: string) =>
      `${right ? 'You called it' : 'Not so'}. ${better} had far the better chances: ${a} expected goals to ${b}, the goals a side would usually score from its shots.`,
    closer: (right: boolean, better: string, a: string, b: string) =>
      `${right ? 'You called it' : 'Not so'}. ${better} had the better chances: ${a} expected goals to ${b}, the goals a side would usually score from its shots.`,
    tenMen: (name: string) => `${name} had a player sent off.`,
  },
  vote: {
    group: 'Skill or luck?',
    yours: 'Your vote',
  },
  quick: {
    group: 'Who was quickest with the ball?',
    choose: 'Pick him',
    yours: 'Your pick',
    hidden: 'face down',
    percentile: 'percentile',
    verdict: (right: boolean, name: string, standing: string, runs: number) =>
      `${right ? 'You got it' : 'Not him'}. ${name} was ${standing}, from ${runs} runs with the ball.`,
    scale:
      'Percentile: the share of strikers he was quicker than. Running with the ball only, not top speed or runs without it.',
  },
  race: {
    lanes: 'The top five, match by match',
    counter: (n: number) => `Match ${n}`,
    lane: (place: number, name: string, points: number) => `${place}. ${name}, ${points} points`,
    question: 'When do Leicester go top for good?',
    watching: 'Watch who is on top.',
    answer: 'top for good',
    halfway: (match: number, leader: string) => `${leader} lead after match ${match}.`,
    choice: (match: number) => `Match ${match}`,
    running: 'And on they go.',
    verdict: (right: boolean, match: number, gap: number) =>
      `${right ? 'You got it' : 'Not that one'}: top for good after match ${match}. Champions by ${gap} points.`,
  },
  seasons: {
    label: 'Leicester titles, out of 1,000',
    value: (n: number) => n.toLocaleString('en-GB'),
    play: 'Play it 1,000 times',
    playing: 'Playing',
    again: 'Play another 1,000',
    count: 'Leicester titles',
    of: (n: number) => `of ${n.toLocaleString('en-GB')} seasons`,
    board: 'One dot is one season. The big yellow ones are Leicester titles.',
    most: 'Most titles in this run',
    result: (titles: number, guess: number) =>
      `In this run Leicester win ${titles}. You said ${guess}.`,
    another: (titles: number, first: number) =>
      `This run: ${titles}. Your score keeps the first, ${first}.`,
  },
  club: {
    group: 'Pick your club',
    none: 'I don’t support any of these',
    loading: 'Opening their season',
    failed: 'That club could not be loaded. Pick another, or go on.',
    another: 'Pick another club',
    place: (place: number, points: number) => `${ordinal(place)}, ${points} points`,
    titles: (n: number) => `Champions in ${n} of the same 1,000 seasons`,
    over: (n: number, rank: number, of: number) =>
      n === 0
        ? 'The points their chances were worth'
        : `${Math.abs(n)} ${Math.abs(n) === 1 ? 'point' : 'points'} ${n > 0 ? 'more' : 'fewer'} than their chances were worth, ${ordinal(rank)} of ${of} on that`,
    scorer: 'Top scorer',
    goals: (name: string, n: number) => `${name}, ${n} goals`,
    best: (pool: string) =>
      /midfield/.test(pool) ? 'Best rated midfielder' : 'Best rated centre-back',
    ranked: (name: string, rank: number, pool: string) => `${name}, ${ordinal(rank)} of ${pool}`,
    quickest: 'Quickest with the ball',
    standing: (name: string, standing: string) => `${name}, ${standing}`,
    hardest: 'Hardest goal',
    goal: (scorer: string, opponent: string, xg: number) =>
      `${scorer} against ${opponent}, xG ${xg}%`,
    watch: 'Watch the goal',
  },
  score: {
    chip: (n: number) => `Score ${n}`,
    plus: (n: number) => `+${n}`,
    said: (added: number, total: number) =>
      `${added} ${added === 1 ? 'point' : 'points'}. Score ${total} out of 10.`,
    large: (n: number) => `${n} out of 10`,
    line: (n: number) =>
      n <= 3
        ? 'Nobody saw this season coming.'
        : n <= 6
          ? 'A good eye for a strange season.'
          : 'Superb. You read that season well.',
    parts: {
      fastest: 'Quickest',
      volley: 'Volley',
      race: 'Title race',
      seasons: '1,000 seasons',
    },
    part: (got: number, of: number) => `${got} of ${of}`,
    challenge: 'Challenge a friend',
  },
  sides,
  /** The odds of a chance, under the answer of the guess. */
  odds: (n: number) => `1 in ${n}`,
  ask: {
    answer: 'Scout Desk’s answer',
    pending: 'Scout Desk is looking',
    failed: 'Scout Desk could not be reached. Go on to the next stop.',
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
    notOurs: 'Not from ScoutLens data',
    source: (name: string) => `Source: ${name}`,
    sources: 'Sources:',
    others: 'See how the others turned out',
    yourPickTag: 'your pick',
    otherPlans: 'See the other plans',
    yourPlanTag: 'your plan',
    marked: (name: string) => `Your man to mark: ${name}.`,
    bothSides: 'Hear both sides',
    yourVoteTag: 'your vote',
    against: 'Still open',
    youAgreed: 'Everton saw what you saw.',
    told: 'What ScoutLens told you',
    likes: 'It likes',
    warns: 'It warns',
    sure: 'How sure',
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
    fan: {
      heading: 'Skill or luck? My vote',
      scoreHeading: 'My title quiz score',
      voted: (vote: string, club?: string) =>
        `Skill or luck? I voted ${vote.toLowerCase()}.${club ? ` My club is ${club}.` : ''}`,
      quickest: (name: string) => `Quickest striker: I said ${name}`,
      striker: 'My quickest striker',
      guess: (xg: number) => `My guess on the volley (xG ${xg}%)`,
      raceValue: (match: number) => `Match ${match}`,
      race: (match: number) => `My top-for-good call (it was ${match})`,
      titles: (n: number) => `My guess at titles in 1,000 (this run: ${n})`,
      shared: (job: string, vote: string) => `${job}’s vote: ${vote}`,
      sharedScore: (job: string, score: number) => `${job}’s score: ${score} out of 10`,
      description: (team: string) =>
        `Was ${team}’s title skill or luck? A quiz with real Premier League data from 2015/16.`,
      alt: (vote: string, quickest?: string, guess?: number) =>
        `Result card: voted ${vote}${quickest ? `, quickest striker ${quickest}` : ''}${guess === undefined ? '' : `, guessed an xG of ${guess}%`}.`,
      altScore: (score: number, vote: string, club?: string) =>
        `Result card: ${score} out of 10, voted ${vote}${club ? `, supports ${club}` : ''}.`,
    },
    plan: {
      heading: (team: string) => `My plan to beat ${team}`,
      marked: (name: string) => `Man to mark: ${name}`,
      guess: (points: number) => `My points guess (chances: ${points})`,
      shared: (job: string, plan: string) => `${job}’s plan: ${plan}`,
      description: (team: string) =>
        `A game plan to beat ${team}, with real Premier League data from 2015/16.`,
      alt: (plan: string, name?: string, guess?: number) =>
        `Result card: ${plan}${name ? `, marking ${name}` : ''}${guess === undefined ? '' : `, guessed ${guess} points`}.`,
    },
  },
};
