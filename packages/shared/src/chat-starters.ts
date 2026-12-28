/**
 * The starter questions of Scout Desk.
 *
 * Design position: one list for the web, which shows them, and for the API, which prepares answers
 * to them ahead of time. A saved answer is found by the question's words, so two copies that drift
 * apart would leave a starter unprepared. Each one must be answerable with the chat's tools.
 */

/** Three per persona, shown on a page with nothing of its own to ask about. */
export const CHAT_PERSONA_STARTERS = {
  scouting: [
    'Who are the best strikers by goals per 90?',
    'Find players similar to the top scorer',
    'Which young players have played the most minutes?',
  ],
  opposition: [
    'How are Leicester City doing?',
    'Where are Leicester City weakest?',
    'How are Arsenal creating their chances?',
  ],
  match: [
    "Which stretch of matches changed Leicester City's season?",
    'How did Arsenal do in their last matches?',
    'How did Tottenham Hotspur do in their last matches?',
  ],
  season: [
    'How did Leicester City do this season?',
    'How did Aston Villa do this season?',
    'Did Arsenal over or under perform their chances?',
  ],
} as const;

/** For a player or team page, where the page's id tells the chat who "this" is. */
export const CHAT_PAGE_STARTERS = {
  player: [
    'How is this player doing this season?',
    'Who plays a similar role to this player?',
    'Where is this player weakest?',
  ],
  team: [
    'How are this team doing this season?',
    'Where is this team weakest?',
    'How is this team creating chances?',
  ],
} as const;

/** On a team page's Investigate tab. */
export const INVESTIGATE_STARTERS = [
  'Where did the season change?',
  'Did the results follow the chances?',
  'Is the home and away form different?',
] as const;
