/**
 * What happened outside the data. Each line and figure was read at its source on the day given, and
 * is always shown with its link under "Not from ScoutLens data".
 */
import { PLAYERS } from './cast';

export interface Source {
  name: string;
  url: string;
  checkedOn: string;
}

export interface RealLifeFact {
  text: string;
  source: Source;
}

/** What became of one of the three. The verdict is our own word; the figures are the sources'. */
export interface Afterwards {
  verdict: string;
  figures: readonly { value: string; label: string }[];
  text: string;
  sources: readonly Source[];
}

const read = (name: string, url: string): Source => ({ name, url, checkedOn: '2026-12-29' });

export const REAL_LIFE = {
  kanteToChelsea: {
    text: 'On 16 July 2016 Chelsea signed N’Golo Kanté for a reported £32m.',
    source: read(
      'Sky Sports',
      'https://www.skysports.com/football/news/11668/10503502/ngolo-kante-seals-32m-transfer-from-leicester-to-chelsea-sky-sources',
    ),
  },
  longShot: {
    text: 'Bookmakers had Leicester at 5,000-1 at the start of the season. They were champions on 2 May 2016.',
    source: read(
      'SI',
      'https://www.si.com/soccer/2016/05/02/leicester-wins-premier-league-tottenham-chelsea-draw',
    ),
  },
  vardyRecord: {
    text: 'On 28 November 2015 Vardy scored for an 11th league match in a row, breaking Ruud van Nistelrooy’s record of 10.',
    source: read(
      'Sky Sports',
      'https://www.skysports.com/football/news/30385/10083015/jamie-vardy-scores-for-an-11th-consecutive-premier-league-game',
    ),
  },
} as const satisfies Record<string, RealLifeFact>;

/** The season after the title. */
export const NEXT_SEASON = {
  place: 12,
  points: 44,
  source: read('Wikipedia', 'https://en.wikipedia.org/wiki/2016%E2%80%9317_Premier_League'),
} as const;

export type RealLifeId = keyof typeof REAL_LIFE;

export const AFTERWARDS: Readonly<Record<number, Afterwards>> = {
  [PLAYERS.gueye]: {
    verdict: 'A big success',
    figures: [
      { value: '99', label: 'tackles won in 2016/17, the most in the league' },
      { value: '108', label: 'games for Everton' },
      { value: '£29m', label: 'paid by PSG in 2019, reported' },
    ],
    text: 'Everton signed him in August 2016 for a reported £7.1m. Three years later PSG paid about four times that.',
    sources: [
      read('premierleague.com', 'https://www.premierleague.com/en/news/405783'),
      read(
        'Sky Sports',
        'https://www.skysports.com/football/news/11671/11773224/idrissa-gueye-completes-move-from-everton-to-paris-saint-germain',
      ),
      read(
        'TNT Sports',
        'https://www.tntsports.co.uk/football/premier-league/2016-2017/everton-sign-idrissa-gueye-from-aston-villa-in-7.1m-deal_sto5705839/story.shtml',
      ),
    ],
  },
  [PLAYERS.coquelin]: {
    verdict: 'A success, in Spain',
    figures: [
      { value: '89', label: 'games for Valencia' },
      { value: '£12m', label: 'paid by Valencia, reported' },
      { value: '1', label: 'Copa del Rey, 2019' },
    ],
    text: 'He stayed at Arsenal until January 2018, then moved to Valencia. In 2018/19 he played 42 games and started the cup final, a 2-1 win over Barcelona.',
    sources: [
      read('Wikipedia', 'https://en.wikipedia.org/wiki/Francis_Coquelin'),
      read(
        'Sky Sports',
        'https://www.skysports.com/football/news/11065/11203677/valencia-announce-signing-of-francis-coquelin-from-arsenal-on-contract-until-2022',
      ),
      read('Wikipedia, the final', 'https://en.wikipedia.org/wiki/2019_Copa_del_Rey_final'),
    ],
  },
  [PLAYERS.kirchhoff]: {
    verdict: 'It did not work out',
    figures: [
      { value: '7', label: 'league games in 2016/17' },
      { value: '433', label: 'minutes in them' },
      { value: 'Dec 2016', label: 'his last game for Sunderland' },
    ],
    text: 'A knee injury against Chelsea ended his season on 17 December 2016. He left when his contract ran out in the summer.',
    sources: [
      read('StatsCrew', 'https://www.statscrew.com/worldfootball/stats/p-kirchjan003'),
      read('Wikipedia', 'https://en.wikipedia.org/wiki/Jan_Kirchhoff'),
    ],
  },
};
