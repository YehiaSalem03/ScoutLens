/**
 * What happened outside the data. Each line was read at its source on the day given, and is always
 * shown with its link under "Not from ScoutLens data".
 */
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
} as const satisfies Record<string, RealLifeFact>;

export type RealLifeId = keyof typeof REAL_LIFE;
