/**
 * The words of the 60-second tour (components/tour). Each stop says why the thing matters, in two
 * sentences at most. What Home needs before a tour is running is in lib/strings.ts.
 */
function list(names: readonly string[]): string {
  const last = names.at(-1) ?? '';
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${last}` : last;
}

const SURE =
  'Further down, thin lines on the bars show how sure each rank is, so a good run is not mistaken for a great player.';

export const tourStrings = {
  stops: {
    pitch: {
      title: 'Every dot is a real shot',
      body: (name: string) =>
        `This is ${name}’s season in shots, with the goals in yellow. Choose a goal to see the match behind it, because a number you can check is worth more than one you have to believe.`,
    },
    headline: {
      title: 'Points are only half the story',
      body: (team: string) =>
        `${team} won more points than their chances were worth. That gap is where scouting starts: was it skill, or luck that will not last?`,
    },
    player: {
      title: 'Good finishing, or good luck?',
      body: (name: string) =>
        `Goals alone can mislead, so ${name}’s sit beside what the chances were worth. ${SURE}`,
    },
    /** The player did not come from the goals ranking, so there are no goals to talk about. */
    playerUnranked: {
      title: 'Ranked against the right players',
      body: `Every figure is ranked against players in the same position, so a defender is never judged like a striker. ${SURE}`,
    },
    compare: {
      title: (players: number) => `${players === 2 ? 'Two' : 'Three'} good players, one decision`,
      body: (names: readonly string[]) =>
        `Scouting ends in a choice, so ${list(names)} share one chart. Each is ranked against players in the same position, and the biggest shape is not always the right signing.`,
    },
    case: {
      title: 'Would it have worked?',
      body: 'ScoutLens picked players from the first half of the season, and the second half marked them. The answer is here, misses included, because a tool you can trust shows you where it was wrong.',
    },
  },
  opening: {
    pitch: 'Going back to the pitch',
    headline: 'Going back to the pitch',
    player: 'Opening the profile',
    compare: 'Opening the comparison',
    case: 'Opening the case study',
  },
  stalled: 'This page has not loaded. Go on to the next stop, or close the tour.',
  stalledLast: 'This page has not loaded. Close the tour and try the page again.',
  back: 'Back',
  next: 'Next',
  finish: 'Finish',
  close: 'Close the tour',
  progress: (stop: number, of: number) => `${stop} of ${of}`,
};
