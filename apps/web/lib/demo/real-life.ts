/**
 * What happened outside the data. Each line was read at its source on the day given, and is always
 * shown with its link under "Not from ScoutLens data".
 */
import { PLAYERS } from './cast';

export interface RealLifeFact {
  text: string;
  sourceName: string;
  sourceUrl: string;
  checkedOn: string;
}

export const REAL_LIFE = {
  kanteToChelsea: {
    text: 'On 16 July 2016 Chelsea signed N’Golo Kanté for a reported £32m.',
    sourceName: 'Sky Sports',
    sourceUrl:
      'https://www.skysports.com/football/news/11668/10503502/ngolo-kante-seals-32m-transfer-from-leicester-to-chelsea-sky-sources',
    checkedOn: '2026-12-29',
  },
  gueyeToEverton: {
    text: 'On 2 August 2016 Everton signed Idrissa Gueye for a reported £7.1m.',
    sourceName: 'TNT Sports',
    sourceUrl:
      'https://www.tntsports.co.uk/football/premier-league/2016-2017/everton-sign-idrissa-gueye-from-aston-villa-in-7.1m-deal_sto5705839/story.shtml',
    checkedOn: '2026-12-29',
  },
  gueyeTackles: {
    text: 'In 2016/17 Gueye won the most tackles of any Premier League player.',
    sourceName: 'premierleague.com',
    sourceUrl: 'https://www.premierleague.com/en/news/405783',
    checkedOn: '2026-12-29',
  },
  coquelinToValencia: {
    text: 'In January 2018 Valencia signed Francis Coquelin for a reported £12m.',
    sourceName: 'Sky Sports',
    sourceUrl:
      'https://www.skysports.com/football/news/11065/11203677/valencia-announce-signing-of-francis-coquelin-from-arsenal-on-contract-until-2022',
    checkedOn: '2026-12-29',
  },
  kirchhoffKnee: {
    text: 'In December 2016 Jan Kirchhoff was ruled out for 12 weeks after knee surgery.',
    sourceName: 'Sky Sports',
    sourceUrl:
      'https://www.skysports.com/football/news/11695/10706156/sunderland-midfielder-jan-kirchhoff-out-for-12-weeks',
    checkedOn: '2026-12-29',
  },
} as const satisfies Record<string, RealLifeFact>;

export type RealLifeId = keyof typeof REAL_LIFE;

/** What became of each of the blind pick's three; the first line is the one told of a player passed on. */
export const AFTERWARDS: Readonly<Record<number, readonly RealLifeId[]>> = {
  [PLAYERS.gueye]: ['gueyeToEverton', 'gueyeTackles'],
  [PLAYERS.coquelin]: ['coquelinToValencia'],
  [PLAYERS.kirchhoff]: ['kirchhoffKnee'],
};
