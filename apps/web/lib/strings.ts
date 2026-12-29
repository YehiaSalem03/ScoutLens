/**
 * Every user-facing string lives here: one place to proofread, and the seam an
 * i18n layer would replace. Functions take the values they interpolate so call sites cannot
 * build a sentence by concatenation.
 */
import { CHAT_PERSONA_STARTERS, INVESTIGATE_STARTERS, ordinal } from '@scoutlens/shared';
import { signed } from './number-text';

/** "58th minute"; a shot in the first minute (minute 0) is the "first minute", not the 0th. */
const minuteText = (minute: number) => (minute < 1 ? 'first minute' : `${ordinal(minute)} minute`);

/** Shown to the owner running the app locally; the public demo keeps the neutral reason. */
const DEV_AI_HINT =
  process.env.NODE_ENV === 'development'
    ? ' To switch it on, add GEMINI_API_KEY or GROQ_API_KEY to apps/api/.env and restart the API.'
    : '';

export const strings = {
  appName: 'ScoutLens',
  tagline: 'Football recruitment analytics',
  nav: {
    home: 'Players',
    teams: 'Teams',
    compare: 'Compare',
    shortlist: 'Shortlist',
    squadLab: 'Squad lab',
    matches: 'Matches',
    howItWorks: 'How it works',
    caseStudy: 'Case study',
  },
  shell: {
    skipToContent: 'Skip to content',
    compSwitcherLabel: 'Competition and season',
    competitionStatic: 'Competition and season (the only one loaded)',
    allCompetitions: 'All competitions',
    metaUnavailable: 'The data service is not responding. Figures below may be missing.',
    dataVersion: (v: string) => `Data ${v}`,
    primaryNav: 'Primary',
    openMenu: 'Open menu',
    closeMenu: 'Close menu',
    menuTitle: 'Menu',
    searchButton: 'Search',
    shortlistLink: (n: number) => `Shortlist, ${n} ${n === 1 ? 'player' : 'players'}`,
    aiOn: 'AI on',
    aiOff: 'AI off',
    aiOffHint: (reason: string | null) =>
      `AI commentary is off${reason ? `: ${reason}` : ''}.${DEV_AI_HINT}`,
    aiOnHint: 'AI commentary is on. Every figure it quotes is checked against the data.',
    breadcrumb: 'Breadcrumb',
    crumbSimilar: 'Similar players',
    crumbReport: 'Report',
    askButton: 'Ask Scout Desk',
  },
  demo: {
    start: 'Start the demo',
    cannotStart: 'The demo needs the season’s data, which is not loading. Try again in a moment.',
  },
  search: {
    title: 'Search ScoutLens',
    label: 'Search players, teams, matches and pages',
    placeholder: 'Search players, teams and matches',
    hint: 'Type at least 2 letters to find players.',
    loading: 'Searching',
    none: (q: string) => `Nothing matches "${q}".`,
    failed: 'Players could not be searched. Try again.',
    resultsLabel: 'Results',
    close: 'Close search',
    results: (n: number) => `${n} ${n === 1 ? 'result' : 'results'}`,
    groups: {
      recent: 'Recent',
      players: 'Players',
      teams: 'Teams',
      matches: 'Matches',
      pages: 'Pages',
      actions: 'Actions',
    },
    footerHint: 'Up and down to move, Enter to open, Esc to close',
    clearRecents: 'Clear recent',
    actions: {
      toggleTheme: 'Switch between light and dark',
      openChat: 'Ask Scout Desk',
      showShortcuts: 'Show keyboard shortcuts',
      comparePlayer: 'Compare this player',
      copyLink: 'Copy link to this page',
    },
    howItWorks: 'How it works',
    matchLabel: (home: string, away: string) => `${home} v ${away}`,
  },
  shortcuts: {
    title: 'Keyboard shortcuts',
    intro: 'Shortcuts are off while you type in a field.',
    then: 'then',
    scopeGlobal: 'Anywhere',
    scopeProfile: 'On a player page',
    search: 'Search',
    goPrefix: 'Go to',
    showHelp: 'Show this list',
    close: 'Close shortcuts',
  },
  share: {
    copyLink: 'Copy link',
  },
  cardImage: {
    download: 'Download image',
    failed: 'The image could not be saved. Try again.',
    modelNote: 'xG and xT are ScoutLens models, not StatsBomb figures.',
  },
  toast: {
    undo: 'Undo',
    undone: 'Undone',
    linkCopied: 'Link copied',
    copyFailed: (url: string) => `The link could not be copied. Copy it from here: ${url}`,
    actionFailed: 'That did not work. Try again.',
  },
  og: {
    alt: 'ScoutLens: its magnifying glass over the centre circle of a floodlit football pitch',
    /** The tab title and the link-preview title of a page about one thing: "Riyad Mahrez · ScoutLens". */
    title: (subject: string) => `${subject} · ScoutLens`,
    home: {
      imageAlt: 'Link preview for ScoutLens: a league headline and a top scorer’s shots on a pitch',
      scorer: (name: string, goals: number, npxg: number) =>
        `${name}: ${goals} non-penalty ${goals === 1 ? 'goal' : 'goals'} from ${npxg.toFixed(1)} npxG`,
    },
    player: {
      imageAlt: (name: string) =>
        `Link preview for ${name}: a percentile radar and the headline finding`,
      /** The description: who the player is, then the page's own finding when it has one. */
      description: (
        name: string,
        position: string,
        team: string | null,
        comp: string,
        finding: string | null,
      ) =>
        `${name}, ${position.toLowerCase()}${team ? ` at ${team}` : ''}, ${comp}. ${finding ?? 'Percentiles, shots and similar players.'}`,
    },
    team: {
      imageAlt: (name: string) => `Link preview for ${name}: points won against expected points`,
      description: (name: string, comp: string) =>
        `${name}, ${comp}: results against the chances they created.`,
      won: 'Points won',
      expected: 'Expected points (xPts)',
    },
    match: {
      imageAlt: (home: string, away: string) =>
        `Link preview for ${home} against ${away}: the score and the expected goals`,
      description: (home: string, away: string, date: string, xg: string | null) =>
        `${home} against ${away}, ${date}.${xg ? ` ${xg}` : ''} Replay the match event by event.`,
      xgLine: (home: number, away: number) =>
        `Expected goals ${home.toFixed(1)} to ${away.toFixed(1)}.`,
      xg: 'Expected goals (xG)',
    },
  },
  footer: {
    logoAlt: 'StatsBomb',
    attribution: 'Data provided by StatsBomb',
    attributionUrl: 'https://github.com/statsbomb/open-data',
    modelNote: 'xG and xT are ScoutLens models, not StatsBomb figures.',
    howItWorks: 'How it works',
  },
  demoOff: {
    title: 'This demo is offline',
    body: 'ScoutLens is not showing its football data right now. The code is still public.',
    link: 'Read the code on GitHub',
  },
  home: {
    title: 'Find your next signing',
    kicker: 'Summer 2016 transfer window',
    takeaway: 'Filter by position, age and minutes, then compare the best fits and shortlist them.',
    /** The h1 when the league table is not available, so the page still opens on a sentence. */
    fallbackTitle: 'Open football data, read like a scout',
    fallbackBody: 'Search players, compare them, and see which teams beat their chances.',
    stats: { players: 'Players', teams: 'Teams', matches: 'Matches' },
    hero: {
      label: (shots: number, goals: number) =>
        `Shot map: ${shots} non-penalty ${shots === 1 ? 'shot' : 'shots'}, ${goals} ${goals === 1 ? 'goal' : 'goals'}`,
      source: (comp: string | null) =>
        comp ? `StatsBomb open data, ${comp}` : 'StatsBomb open data',
      caption: (name: string) => `${name}, non-penalty shots`,
      counter: { goals: 'Goals', npxg: 'npxG' },
      goalsLayer: 'Goals on the shot map',
      card: {
        versus: (opponent: string, venue: 'home' | 'away' | null) =>
          `vs ${opponent}${venue ? ` (${venue})` : ''}`,
        gameweek: (week: number | null, date: string) =>
          week === null ? date : `Gameweek ${week} · ${date}`,
        chance: (minute: number, xg: number | null, bodyPart: string | null) =>
          [
            minuteText(minute),
            xg === null ? null : `xG ${xg.toFixed(2)}`,
            bodyPart ? bodyPart.toLowerCase() : null,
          ]
            .filter(Boolean)
            .join(' · '),
        cardLabel: (isGoal: boolean, minute: number) =>
          `${isGoal ? 'Goal' : 'Shot'}, ${minuteText(minute)}`,
        watch: 'Watch the goal',
        replay: 'See how it was scored',
        goalLabel: (minute: number, xg: number | null, replay: boolean) =>
          `Goal, ${minuteText(minute)}${xg === null ? '' : `, xG ${xg.toFixed(2)}`}${replay ? ', watch replay' : ''}`,
      },
    },
    story: {
      headline: (team: string, pts: number) =>
        `${team} beat their chances by ${pts.toFixed(1)} points`,
      detail: (pts: number, xpts: number) =>
        `They won ${pts} points from chances worth ${xpts.toFixed(1)} expected points (xPts).`,
      won: 'Points won',
      worth: 'Chances were worth',
      xptsNote: 'Expected points (xPts) are what the chances were worth.',
      open: (team: string) => `See how ${team} did it`,
      figureLabel: (team: string, pts: number, xpts: number) =>
        `${team}: ${pts} points won, ${xpts.toFixed(1)} expected points`,
    },
    spotlight: {
      label: 'Most non-penalty goals',
      goals: (n: number) => `${n} non-penalty ${n === 1 ? 'goal' : 'goals'}`,
      noGoals: 'Top of the non-penalty goals ranking',
    },
    entries: {
      label: 'Start here',
      intro: 'Four steps, about two minutes.',
      team: {
        title: 'Read a team’s season',
        body: (team: string) =>
          `Where ${team} gained and lost points against what their chances were worth.`,
        cta: 'Open the team',
      },
      player: {
        title: 'Open a player',
        body: (name: string) =>
          `${name} scored the most non-penalty goals. Every figure shows its percentile and most show a likely range.`,
        cta: 'Open the profile',
      },
      compare: {
        title: 'Compare the top three',
        body: (names: string) => `${names}, side by side.`,
        cta: 'Or compare the top three',
      },
      match: {
        title: 'Relive a match',
        body: (home: string, away: string, score: string) =>
          `${home} ${score} ${away}, replayed from kick-off.`,
        cta: 'Play the match',
      },
      ask: {
        title: 'Ask a question',
        question: (team: string) => `Did ${team} over or under perform their chances?`,
        cta: 'Show the answer',
        pending: 'Looking it up',
        failed: 'Scout Desk could not be reached. Your question was not answered; try again.',
        openDesk: 'Continue in Scout Desk',
        answerLabel: 'Answer',
      },
    },
    searchTitle: 'Find your next signing',
    updating: 'Updating…',
    moreFilters: 'More filters',
    fewerFilters: 'Fewer filters',
    clearFilters: 'Clear filters',
    searchAllPositions: 'Search all positions',
    /** One line per result on phones, where the table columns are hidden. */
    rowMeta: (position: string, age: string, minutes: number, matches: number) =>
      `${position}, age ${age}, ${minutes.toLocaleString('en-GB')} minutes, ${matches} appearances`,
    positionChips: 'Position',
    anyChip: 'All positions',
    midfield: {
      label: 'Midfield role',
      any: 'All midfielders',
      six: 'Holding midfielder (6)',
      eight: 'Box-to-box or playmaker (8)',
      note: 'Rated midfielders only. A player between roles shows under both.',
    },
    filtersLabel: 'Filters',
    selectColumn: 'Select',
    selectRow: (name: string) => `Select ${name}`,
    selectedCount: (n: number) => `${n} selected`,
    compareSelected: 'Compare selected',
    compareNeed: 'Select 2 or 3 players to compare',
    roleTitle: 'Role: a cluster of players with a similar playing style within the position',
    compareMax: 'Compare takes at most 3 players',
    addSelected: 'Add to shortlist',
    clearSelection: 'Clear selection',
    addedMany: (n: number) => `${n} ${n === 1 ? 'player' : 'players'} added to your shortlist.`,
    alreadyListed: 'Those players are already on your shortlist.',
    searchLabel: 'Search players',
    searchPlaceholder: 'Name or nickname',
    position: 'Position',
    ageMin: 'Min age',
    ageMax: 'Max age',
    minMinutes: 'Minimum minutes played',
    minMinutesReason: (n: number) =>
      `Players under ${n} minutes are hidden: their per-90 figures swing too much to compare.`,
    sortBy: 'Sort by',
    basisLabel: 'Rank by',
    basisTotal: 'Total',
    basisPer90: 'Per 90',
    competition: 'Competition',
    resultCount: (total: number) => `${total} ${total === 1 ? 'player' : 'players'}`,
    totalAndRate: (total: string, rate: string) => `${total} total · ${rate}`,
    ageUnknownExcluded: (n: number) => `Unknown age excluded: ${n}`,
    errorTitle: 'Could not load players',
    errorBody: 'The search did not go through. Try again.',
    retry: 'Try again',
    emptyTitle: 'No players found',
    empty: (parts: { position?: string; minMinutes: number; query?: string }) => {
      const who = parts.position ?? 'players';
      const mins = parts.minMinutes > 0 ? ` with ≥ ${parts.minMinutes} min` : '';
      const q = parts.query ? ` matching “${parts.query}”` : '';
      return `No ${who}${mins}${q} match these filters.`;
    },
    emptyHint: 'Widen the filters or clear the search.',
    previous: 'Previous',
    next: 'Next',
    page: (page: number, pages: number) => `Page ${page} of ${pages}`,
    columns: {
      player: 'Player',
      position: 'Pos',
      age: 'Age',
      minutes: 'Minutes played',
      matches: 'Appearances',
      keyMetrics: 'Key metrics (percentile in position)',
    },
    compact: {
      viewLabel: 'Table density',
      viewCompact: 'Compact',
      viewDetailed: 'Detailed',
      /** The header of the lead column when the list is sorted by a person column, not a metric. */
      leadMetric: 'Lead metric',
      minutes: 'Minutes',
      keyMetrics: 'Key metrics (percentile)',
      total: (n: string) => `${n} total`,
      /** Added to the team line of a slim card on phones, where the position and age columns are hidden. */
      mobileMeta: (position: string, age: string, minutes: number, hasTeam: boolean) =>
        `${hasTeam ? ', ' : ''}${position}, age ${age}, ${minutes.toLocaleString('en-GB')} min`,
    },
    profiles: {
      title: 'Start from a type',
      hint: 'Pick a type of player. ScoutLens fills in the position, the metrics and how much each one counts. You can change any of it.',
      group: 'Player types',
      onePosition: 'To see the types for every position, choose All positions below.',
      noTypes:
        'There are no types for this position. Choose All positions below to see the others.',
    },
    describe: {
      modeLabel: 'Search by',
      modeName: 'Name',
      modeDescribe: 'Describe',
      label: 'Describe the player you want',
      placeholder: 'For example: young ball-playing centre-back',
      examplesLabel: 'Try one of these',
      examples: [
        'Young ball-playing centre-back',
        'Press-resistant midfielder, at least 1500 minutes',
        'Striker under 24 who presses a lot',
      ],
      submit: 'Find players',
      reading: 'Reading your description…',
      readByAi: 'Read by AI',
      readByRules: 'Matched without AI',
      aiOffNote: (reason: string | null) =>
        `${reason ? `${reason} ` : ''}ScoutLens matched the words it knows: type names, positions, ages and minutes.`,
      fallbackNote: (reason: string | null) =>
        `${reason ? `${reason} ` : ''}ScoutLens matched the words it knows instead.`,
      notInData: (words: string[]) => `Not in this data: ${words.join(', ')}.`,
      appliedNote: 'The filters and chips below are now set. Change any of them.',
      nothingFound:
        'No filter could be made from that. Name a position or a player type, or add an age or minutes.',
      tooFast: 'Too many descriptions in a minute. Wait a moment and try again.',
      failedTitle: 'Could not read your description',
      failedBody: 'The request did not go through. Your filters are unchanged.',
      refusedTitle: 'ScoutLens cannot search for that',
      notesLabel: 'What changed',
    },
    criteria: {
      label: 'Search criteria',
      weightsTitle: 'Metrics that count',
      minTitle: 'Minimum percentile',
      weightValue: (n: number) => `Weight ${n} of 3`,
      lower: (label: string) => `Lower the weight of ${label}`,
      raise: (label: string) => `Raise the weight of ${label}`,
      minInput: (label: string) => `Minimum percentile for ${label}`,
      percentileSuffix: 'percentile',
      remove: (label: string) => `Remove ${label}`,
      role: (role: string) => `Role: ${role}`,
      clearAll: 'Clear criteria',
      scoreNote:
        'The score is the weighted average of each metric’s percentile among players in the same position, from 0 to 100.',
      excluded: (n: number) =>
        `${n} ${n === 1 ? 'player is' : 'players are'} left out: too few minutes or attempts to rank on these metrics.`,
      how: 'How this type is built',
      edited: 'You have changed this type, so the list below no longer matches it exactly.',
      reasonsLabel: 'Why each metric is in this type',
      floorLine: (label: string, min: number) => `${label}: at least the ${min}th percentile`,
      minutesLine: (n: number) => `Players need at least ${n} minutes.`,
    },
    score: {
      column: 'Score',
      aria: (n: number) => `Score ${n} out of 100`,
      matched: (label: string, percentile: number, weight: number | null, min: number | null) =>
        `${label}: ${percentile}th percentile${weight !== null ? `, weight ${weight}` : ''}${min !== null ? `, floor ${min}` : ''}`,
    },
    noPercentile: 'n/a',
    sortedBy: 'Sorted by',
    sortedByAria: (label: string) => `Sorted by ${label}`,
  },
  ai: {
    badgeAi: 'AI',
    badgeEvidenced: 'AI · evidenced',
    badgeComputed: 'Computed',
    badgeGeneral: 'General football knowledge, not from the data',
    badgeAiHint:
      'Written by a model around figures computed by ScoutLens. Hover a highlighted figure to see where it came from.',
    badgeComputedHint: 'Computed by ScoutLens from the card figures; no model wrote this.',
    askWhy: 'Ask why',
    askWhyBusy: 'Working out why',
    askWhyLoading: 'Working out why…',
    whyRejected:
      'The AI draft did not pass the evidence check, so this is the computed answer instead.',
    whyAiOff: 'AI commentary is off, so this is the computed answer.',
    askWhyFailed: 'Could not load an explanation. The figures above are unaffected.',
    whyLabel: 'Why this card looks this way',
    factFrom: (field: string, card: string) => `From the ${card} card, field ${field}`,
    draftLabel: 'AI draft: check the numbers',
    citation: (n: number, display: string) => `Source ${n}: ${display}`,
    sources: {
      summary: (n: number) => `Sources considered (${n})`,
      cited: 'cited',
      none: 'No figures were offered for this card.',
    },
    confidence: {
      lowSample: 'Low sample',
    },
    unavailable: (reason: string) => `AI commentary is off: ${reason}${DEV_AI_HINT}`,
  },
  chat: {
    open: 'Ask Scout Desk',
    close: 'Close',
    title: 'Scout Desk',
    subtitle:
      'Ask about players, teams and squad swaps. Figures come only from the loaded data; general football knowledge is labelled.',
    inputLabel: 'Your question',
    /** One of the shared starters, so the example is a question known to work. */
    placeholder: CHAT_PERSONA_STARTERS.season[0],
    send: 'Send',
    sending: 'Looking it up',
    writing: 'Writing the answer',
    /** Shown under the line above once a step has taken a while. */
    slow: 'Sorry, this is taking longer than expected. The model is still thinking.',
    stop: 'Stop',
    stopped: 'Stopped. Ask again whenever you are ready.',
    stepsLabel: 'What Scout Desk is looking up',
    stepNoResult: 'no result',
    /** One live line per tool call; shows what is being read, never a figure. */
    stepLabels: {
      rank_players: 'Ranking players',
      player_report: 'Reading a player report',
      team_report: 'Reading a team report',
      rank_teams: 'Ranking teams',
      find_matches: 'Checking matches',
      query_matches: 'Checking matches',
      run_squad_whatif: 'Running a squad swap',
      get_card: 'Reading a card',
      define_term: 'Looking up a term',
      explain_shot: 'Reading a shot',
      top_actions: 'Finding the biggest actions',
      flag_series: 'Flagging a trend',
    } as Record<string, string>,
    stepFallback: 'Looking something up',
    earlierBuild: 'From an earlier data build',
    memoryOnly:
      'This browser is blocking storage, so this conversation is kept in memory only and will be lost when you close the tab.',
    clear: 'New chat',
    you: 'You',
    analyst: 'Scout Desk',
    failed: 'Scout Desk could not be reached. Your question was not answered; try again.',
    maxLength: 'Questions are limited to 500 characters.',
    privacy: 'Questions are sent to an outside AI service, so leave out personal details.',
    personaLabel: 'Ask as',
    personas: {
      scouting: 'Scouting',
      opposition: 'Opposition',
      match: 'Match',
      season: 'Season',
    },
    askAbout: {
      menu: 'Ask Scout Desk about this',
      chip: (title: string) => `About: ${title}`,
      removeChip: (title: string) => `Stop asking about ${title}`,
      seed: 'Explain this card',
    },
    followUpLabel: 'Ask next',
    toolsUsed: (n: number) => (n === 1 ? 'Looked up 1 thing' : `Looked up ${n} things`),
    toolOk: 'done',
    toolFailed: 'failed',
    caveatLabel: 'Limits on this answer',
    /** A cautionary line the model left unlabelled. */
    watch: 'Watch:',
    factSource: (field: string) => `From ScoutLens data: ${field}`,
    unavailable: (reason: string) => `AI is off: ${reason}${DEV_AI_HINT}`,
  },
  card: {
    errorTitle: 'This card failed to render',
    errorBody: 'The rest of the page is unaffected.',
    retry: 'Try again',
    noData: 'No data for this card.',
    unsupported: (type: string) => `The ${type} visual is not available on this screen yet.`,
    loading: 'Loading card',
    caveatLabel: 'Caveats',
  },
  pitch: {
    shotMapLabel: (n: number, goals: number, xg: number) =>
      `Shot map: ${n} ${n === 1 ? 'shot' : 'shots'}, ${goals} ${goals === 1 ? 'goal' : 'goals'}, ${xg.toFixed(2)} xG in total`,
    passMapLabel: (n: number, progressive: number) =>
      `Pass map: ${n} ${n === 1 ? 'pass' : 'passes'}, ${progressive} progressive`,
    heatmapLabel: (touches: number) => `Touch heatmap: ${touches} touches`,
    defensiveMapLabel: (n: number) => `Defensive actions: ${n} marked on the pitch`,
    radarLabel: (title: string, names: string[], axes: number) =>
      `${title}: ${names.join(', ')} across ${axes} metrics, percentile 0 to 100`,
    xgTimelineLabel: (summary: string) => `Cumulative xG over the match: ${summary}`,
    shotTooltip: (p: {
      minute: number;
      xg: number | null;
      outcome: string;
      extra: string;
      xgot?: number | null;
      reasons?: Array<{ label: string; value: string | number | null; pull: number }> | null;
    }) =>
      `${p.minute}' ${p.outcome}${p.extra}, ${p.xg === null ? 'xG n/a' : `${p.xg.toFixed(2)} xG`}${p.xgot == null ? '' : `, ${p.xgot.toFixed(2)} post-shot xG`}${
        p.reasons && p.reasons.length > 0
          ? `. Why: ${p.reasons
              .map(
                (r) =>
                  `${r.label.toLowerCase()}${typeof r.value === 'string' ? ` (${r.value.toLowerCase()})` : ''} ${r.pull >= 0 ? 'raises' : 'lowers'} it`,
              )
              .join(', ')}`
          : ''
      }`,
    passTooltip: (p: {
      minute: number;
      outcome: string;
      progressive: boolean;
      xt: number | null;
    }) =>
      `${p.minute}' pass, ${p.outcome.toLowerCase()}${p.progressive ? ', progressive' : ''}${p.xt === null ? '' : `, xT ${signed(p.xt, 3)}`}`,
    defensiveTooltip: (p: { minute: number; kind: string; outcome: string | null }) =>
      `${p.minute}' ${p.kind}${p.outcome ? `, ${p.outcome.toLowerCase()}` : ''}`,
    binTooltip: (touches: number) => `${touches} ${touches === 1 ? 'touch' : 'touches'}`,
    radarTooltip: (
      series: string,
      axis: string,
      percentile: number | null,
      readout: string | null,
      standing: string | null = null,
    ) => {
      if (percentile === null) return `${series}, ${axis}: not available`;
      const words = standing
        ? [readout, standing].filter(Boolean).join(', ')
        : `${readout ? `${readout} · ` : ''}${ordinal(Math.round(percentile))} percentile`;
      return `${series}, ${axis}: ${words}`;
    },
    /** Where a figure stands among its pool: "3rd highest of 67 midfielders". */
    standing: {
      ends: { low: 'lowest', high: 'highest' },
      speedEnds: { low: 'slowest', high: 'quickest' },
      better: 'better',
      higher: 'higher',
      quicker: 'quicker',
      place: (word: string, place: number, joint: boolean, pool: string) =>
        `${joint ? 'joint ' : ''}${place === 1 ? '' : `${ordinal(place)} `}${word} of ${pool}`,
      than: (verb: string, share: number, pool: string) => `${verb} than ${share}% of ${pool}`,
    },
    timelineTooltip: (p: {
      series: string;
      minute: number;
      xg: number;
      total: number;
      goal: boolean;
    }) =>
      `${p.series}: ${p.minute}' ${p.goal ? 'goal' : 'shot'}, ${p.xg.toFixed(2)} xG, ${p.total.toFixed(2)} so far`,
    sizeNote: 'Size shows xG.',
    legendShots: {
      goal: 'Goal',
      on_target: 'On target',
      blocked: 'Blocked',
      off_target: 'Off target',
    },
    legendPasses: {
      progressive: 'Progressive',
      complete: 'Complete',
      incomplete: 'Incomplete',
    },
    progressiveOnly: 'Progressive passes only',
    chances: {
      label: (n: number, assists: number, xa: number) =>
        `Chances created: ${n} ${n === 1 ? 'pass' : 'passes'} led to a shot, ${assists} ${assists === 1 ? 'assist' : 'assists'}, ${xa.toFixed(2)} expected assists`,
      assistsOnly: 'Assists only',
      bigOnly: 'Big chances only',
      legendAssist: 'Assist (filled)',
      legendKeyPass: 'Key pass (outline)',
      sizeNote: 'Marker size shows the xG of the shot that followed.',
      totalsLabel: 'Totals',
      keyPasses: 'Key passes',
      assists: 'Assists',
      xa: 'xA',
      bigChances: 'Big chances created',
      bigNote: (xg: number) => `A big chance is a shot worth ${xg} xG or more.`,
      tooltip: (p: { minute: number; xg: number | null; assist: boolean; big: boolean }) =>
        `${p.minute}' ${p.assist ? 'assist' : 'key pass'}${p.big ? ', big chance' : ''}, shot ${p.xg === null ? 'xG n/a' : `${p.xg.toFixed(2)} xG`}`,
      empty: 'None of the passes shown match these filters.',
    },
    defensiveKinds: {
      Duel: 'Tackle or duel',
      Interception: 'Interception',
      Block: 'Block',
      Clearance: 'Clearance',
      'Ball Recovery': 'Recovery',
    },
    heatmapNote: 'Darker cells hold more touches.',
    dataTable: {
      minute: 'Minute',
      outcome: 'Outcome',
      xg: 'xG',
      type: 'Type',
      from: 'From',
      to: 'To',
      touches: 'Touches',
      cell: 'Cell',
      metric: 'Metric',
      progressive: 'Progressive',
      minuteHeader: 'Min',
      team: 'Team',
      total: 'Total',
      goal: 'Goal',
    },
    radarLegendLabel: 'Metrics in chart order',
    attackDirection: 'Attacking direction',
  },
  profile: {
    ageKnown: (age: number) => `Age ${Math.floor(age)} at season start`,
    ageUnknown: 'Age unknown',
    minutesApps: (minutes: number, apps: number) =>
      `${Math.round(minutes)} min in ${apps} ${apps === 1 ? 'match' : 'matches'}`,
    seasonLabel: 'Competition-season',
    seasonLink: (comp: string, team: string | null) => (team ? `${comp} (${team})` : comp),
    noPosition: 'Position not recorded',
    headerErrorTitle: 'Could not load this player',
    headerErrorBody: 'This player did not load. Try again.',
    notFoundTitle: 'Player not found',
    highlightsTitle: 'Highlights',
    strengths: 'Strengths',
    weaknesses: 'Weaknesses',
    seeEvidence: 'See evidence',
    speed: {
      line: 'Running with the ball only: it says nothing about top speed, or runs without the ball.',
      sentence: (words: string) => `${words.charAt(0).toUpperCase()}${words.slice(1)}`,
      runs: (n: number) => `From ${n} runs with the ball.`,
    },
    percentile: (n: number) => `${ordinal(Math.round(n))} percentile`,
    percentileRange: (p: number, lo: number, hi: number) =>
      `${ordinal(Math.round(p))} percentile, 80% range ${ordinal(Math.round(lo))} to ${ordinal(Math.round(hi))}`,
    estimate: {
      show: (minutes: number | null) =>
        minutes === null
          ? 'Show estimates'
          : `Show estimates (${Math.round(minutes)} minutes played)`,
      hide: 'Hide estimates',
      tag: 'Estimate',
    },
    vaep: {
      perNinety: (v: number) => `${signed(v, 2)} per 90`,
      split: (off: number, def: number) =>
        `${signed(off, 2)} from chances, ${signed(def, 2)} from preventing them`,
      empty: 'No action values for this player in this season.',
      topEmpty: 'No action values for this player in this season.',
      minute: (m: number) => `${m}'`,
      against: (o: string) => `v ${o}`,
      value: (v: number) => signed(v, 2),
      watchLink: 'Watch',
      watchHidden: 'this action in the replay',
    },
    cardTitles: {
      radar: 'Season radar',
      speed_on_ball: 'Speed on the ball',
      form_trend: 'Form trend',
      key_metrics_table: 'Key metrics',
      aerials: 'Aerial duels',
      possession_adjusted: 'Defending, adjusted for possession',
      chance_creation: 'Chance creation',
      crossing: 'Crosses and entry passes',
      pressing: 'Pressing',
      game_state: 'Game state',
      rating: 'Rating',
      vaep: 'Possession value (VAEP)',
      top_actions: 'Biggest actions',
      similar_preview: 'Similar players',
      shot_map: 'Shot map',
      heatmap: 'Touch heatmap',
      pass_map: 'Pass map',
      chances_created: 'Chances created',
      defensive_map: 'Defensive actions',
    } as Record<string, string>,
    cardFailedTitle: 'This card could not be built',
    cardFailedBody: 'The rest of the profile is unaffected.',
    cardMissing: 'The server did not return this card.',
    cardRetry: 'Try again',
    pitchTabsLabel: 'Pitch views',
    pitchTabs: {
      shots: 'Shots',
      touches: 'Touches',
      passes: 'Passes',
      creation: 'Chances created',
      defensive: 'Defensive',
    },
    addToShortlist: 'Add to shortlist',
    onShortlist: 'On your shortlist',
    addedToShortlist: (name: string) => `${name} added to your shortlist.`,
    reportLink: 'Print report',
    formTrend: {
      axisLabel: 'Team match',
      gap: 'Did not play',
      value: (v: number) => v.toFixed(2),
      pointLabel: (match: number, value: number | null, played: boolean) =>
        `Match ${match}: ${value === null ? 'n/a' : value.toFixed(2)}${played ? '' : ' (did not play)'}`,
    },
    keyMetrics: { metric: 'Metric', total: 'Total', per90: 'Per 90', percentile: 'Percentile' },
    panel: {
      context: 'For context, not ranked',
      contextHint: 'Volume alone does not say whether this is good or bad.',
    },
    seasonTotal: (v: number) => `${Number.isInteger(v) ? v : v.toFixed(1)} in total`,
    notAvailable: 'n/a',
    compareLink: 'Compare',
    tabsLabel: 'Player sections',
    tabs: { overview: 'Overview', pitch: 'Pitch maps', similar: 'Similar', report: 'Report' },
    heroStatsLabel: 'Headline figures',
    kicker: (team: string | null, position: string) =>
      [team, position].filter((p) => p && p !== '–').join(' · '),
    similarAll: 'See all similar players',
    similarIntro: 'The five closest players by playing style, within the same position group.',
    reportTitle: 'Print-ready scouting report',
    reportBody:
      'A one-page scouting report: what kind of player this is, what stands out, what to worry about and how sure we are.',
    stickyLabel: 'Player summary',
    stickyFacts: (age: string, minutes: number) => `Age ${age} · ${minutes} min`,
    removedFromShortlist: (name: string) => `${name} removed from your shortlist.`,
    shortcutShortlist: 'Add to or remove from shortlist',
    board: {
      tallyLabel: 'Non-penalty goals against expected goals',
      goals: 'Non-penalty goals',
      from: 'from',
      expected: 'Expected (npxG)',
      finding: (goals: number, npxg: number): string => {
        const gap = goals - npxg;
        const scored = `${goals} non-penalty ${goals === 1 ? 'goal' : 'goals'} from ${npxg.toFixed(1)} expected`;
        if (Math.abs(gap) < 0.75) return `${scored}: about what the chances suggest.`;
        return gap > 0
          ? `${scored}: ${gap.toFixed(1)} more than the chances suggest.`
          : `${scored}: ${Math.abs(gap).toFixed(1)} fewer than the chances suggest.`;
      },
      shotMapLabel: (n: number) =>
        `Shot map of ${n} non-penalty ${n === 1 ? 'shot' : 'shots'} in the attacking third`,
      magnetLabel: (name: string) => `${name}, average shot position`,
      legendGoal: 'Goal',
      legendMiss: 'No goal',
      caption: 'Circle size is xG. The magnet sits at the average shot position.',
      captionPlain: 'Circle size is xG.',
    },
    ask: {
      title: 'Ask about this player',
      intro: 'Figures come only from the loaded data, and every one is checked.',
      startersLabel: 'Starter questions',
      pending: 'Looking it up',
      failed: 'Scout Desk could not be reached. Your question was not answered; try again.',
      openDesk: 'Continue in Scout Desk',
      answerLabel: 'Answer',
    },
  },
  rating: {
    outOf: 'out of 100',
    standing: (rank: number, pool: string) => `Ranked ${ordinal(rank)}, compared with ${pool}`,
    partScore: (score: number) => `${Math.round(score)} of 100`,
    stats: (pool: string) => `Stats by weight, each a percentile against ${pool}`,
    otherStats: (label: string) => `Show the stats for ${label}`,
    fewerIsBetter: (label: string) => `${label} (fewer is better)`,
    weight: (weight: number) => `Weight ${weight}`,
    /** The report's one line per rating; a centre-back's two parts follow it. */
    line: (label: string, score: number, rank: number, pool: string) =>
      `${label}: ${Math.round(score)} out of 100, ${ordinal(rank)} of ${pool}.`,
    part: (label: string, score: number) => `${label} ${Math.round(score)}.`,
    failed: 'The rating could not be built.',
    limits: 'The weights are our judgement, and positioning cannot be seen.',
  },
  compare: {
    title: 'Compare players',
    pickerLabel: 'Add a player to compare',
    pickerPlaceholder: 'Search a player (2+ letters)',
    pickerEmpty: (q: string) => `No players match "${q}".`,
    pickerSearching: 'Searching…',
    pickerError: 'Search failed. Try again.',
    pickerFull: (max: number) =>
      `Comparing ${max} players, the most the radar can show. Remove one to add another.`,
    pickerResult: (name: string, team: string | null, position: string | null) =>
      [name, team, position].filter(Boolean).join(' · '),
    selectedLabel: 'Players in this comparison',
    remove: (name: string) => `Remove ${name}`,
    unknownPlayer: (id: number) => `Player ${id}`,
    prompt: 'Pick at least two players to compare them side by side.',
    needMore: (have: number) => `${have} player selected. Add at least one more.`,
    errorTitle: 'The comparison could not be loaded',
    errorBody:
      'A player in the list may not exist or may have no minutes in the selected competition-season.',
    retry: 'Try again',
    cardTitles: {
      radar_overlay: 'Radar comparison',
      metric_table: 'Metric comparison',
      shot_maps: 'Shot maps',
      compare_verdict: 'Who to pick',
      compare_context: "Context the stats don't show",
    } as Record<string, string>,
    verdict: {
      label: 'Who to pick',
      strongest: 'Strongest at',
      weakest: 'Weakest at',
      none: 'Not enough ranked metrics to say.',
    },
    context: {
      missing: 'No availability or team context could be read for this player.',
      availability: (apps: number, of: number, starts: number, missed: number, injured: number) =>
        [
          `Played ${apps} of ${of} league matches (${starts} ${starts === 1 ? 'start' : 'starts'}).`,
          missed > 0 ? `Missed ${missed}, reason not in the data.` : 'Missed none.',
          injured > 0
            ? `Taken off injured ${injured === 1 ? 'once' : `${injured} times`}.`
            : 'Never taken off injured.',
        ].join(' '),
      minutesShare: (pct: number) => `Played ${pct}% of his team's league minutes.`,
      teamShare: (npxg: number | null, shots: number | null) =>
        `Took ${[
          npxg === null ? null : `${npxg}% of his team's non-penalty xG`,
          shots === null ? null : `${shots}% of its non-penalty shots`,
        ]
          .filter(Boolean)
          .join(' and ')}.`,
      age: (age: number) => `Aged ${Math.floor(age)} at the start of the season.`,
      penalties: (n: number) =>
        n === 0 ? 'Took no penalties.' : `Took ${n} ${n === 1 ? 'penalty' : 'penalties'}.`,
      smallSample: (items: { label: string; need: number | null }[], minutes: number | null) =>
        `Small sample: ${items
          .map((i) =>
            i.need === null ? i.label : `${i.label} needs about ${Math.round(i.need)} minutes`,
          )
          .join(
            '; ',
          )}${minutes === null ? '' : `; he has ${Math.round(minutes)}`}. Until then these can swing.`,
      enoughSample: 'Enough minutes behind every metric a single season can settle.',
      luckHeavy: (labels: string[]) =>
        `${labels.join(', ')} swing a lot by luck within one season; lean on xG and xA.`,
      stateTitle: 'Per 90 by game state',
      stateNote:
        'Per 90 while his team was winning, drawing or losing. Few minutes means a noisy figure.',
      stateMetric: 'Metric',
      stateHead: (state: string, minutes: number) => `${state} (${minutes} min)`,
      states: { winning: 'Winning', drawing: 'Drawing', losing: 'Losing' } as Record<
        string,
        string
      >,
    },
    metric: 'Metric',
    leader: 'Best of these players on this metric',
    leaderMark: 'best',
    percentileShort: (p: number) => `${ordinal(Math.round(p))} pct`,
    /** After a figure that is itself a place: "91st percentile". */
    percentileUnit: 'percentile',
    takeawayPrompt: 'Pick two or three players to see who leads on each metric.',
    verdictFootnote: 'Read from percentiles within each position group.',
    takeawayLeaders: (parts: { name: string; leads: number }[], total: number) =>
      `${parts.map((p) => `${p.name} leads on ${p.leads} of ${total}`).join(', ')} metrics.`,
    leads: (n: number, total: number) => `Leads ${n} of ${total} metrics`,
    lowerBetter: 'lower is better',
    categories: {
      shooting: 'Shooting',
      creation: 'Creation',
      progression: 'Progression and possession',
      defending: 'Defending',
      other: 'Other',
    } as Record<string, string>,
    tableNote:
      "Figures are per 90 (rates in %). Percentile is within the player's own position group. On lower-is-better rows the bar shows the percentile, so the longest bar is always the best.",
    shotLegend: {
      goal: 'Goal, filled in the player’s colour',
      miss: 'No goal',
      size: 'Size shows xG',
    },
    shotsSummary: (name: string, shots: number, goals: number, xg: number | null) =>
      `${name}: ${shots} non-penalty ${shots === 1 ? 'shot' : 'shots'}, ${goals} ${goals === 1 ? 'goal' : 'goals'}${xg === null ? '' : `, ${xg.toFixed(2)} xG`}`,
    suggestions: {
      label: 'Suggested comparisons',
      title: 'Or start with one of these',
      intro: 'Each is the top three in a position group, ranked on that position’s lead metric.',
      groups: {
        ST: 'Strikers',
        AM_W: 'Wingers and attacking midfielders',
        DM_CM: 'Midfielders',
      } as Record<string, string>,
      open: (names: string[]) => `Compare ${names.join(', ')}`,
      action: 'Compare these players',
    },
    viewProfile: (name: string) => `Open profile of ${name}`,
  },
  similar: {
    title: (name: string) => `Players similar to ${name}`,
    filtersLabel: 'Similarity filters',
    maxAge: 'Max age',
    maxMinutes: 'Max minutes played',
    otherComps: 'Other competitions only',
    otherCompsUnavailable: 'Not available',
    errorTitle: 'Similar players could not be loaded',
    errorBody: 'This did not load. Try again.',
    retry: 'Try again',
    unavailableTitle: 'No similarity profile for this player',
    poolLine: (pool: number, shown: number, dims: number) =>
      `${shown} of ${pool} candidates shown, compared on ${dims} metrics`,
    noMatchTitle: 'No similar players match these filters',
    noMatch: (active: string[]) =>
      active.length === 0
        ? 'No candidates are left to compare.'
        : `Nothing is left after: ${active.join('; ')}. Loosen one of them.`,
    filterDescribed: {
      maxAge: (v: number) => `age ${v} or younger`,
      maxMinutes: (v: number) => `${v} minutes or fewer`,
      otherComps: 'other competitions only',
    },
    score: (s: number) => `${Math.round(s * 100)}% similar`,
    scoreLabel: 'Similarity',
    shared: 'Shared strengths',
    noShared: 'No metric where both are well above their position group.',
    difference: 'Biggest difference',
    differenceText: (label: string, higher: 'target' | 'other', target: string, other: string) =>
      `${higher === 'target' ? target : other} is much higher on ${label}`,
    quickerDifference: (name: string) => `${name} is much quicker on the ball`,
    bothQuick: 'Both are quick on the ball.',
    paceCounts:
      'Speed on the ball counts in the score: how quickly a player runs with it, not his top speed or his runs without it.',
    paceTarget: (name: string, words: string) => `${name} is ${words}.`,
    paceTargetUnknown: (name: string) => `${name} has too few runs with the ball to say.`,
    paceRow: (words: string) => `Speed on the ball: ${words}`,
    /** The pool of a neighbour's percentile, which the list does not count out. */
    pacePool: 'those in his position',
    meta: (team: string | null, age: number | null, minutes: number) =>
      [team, age === null ? 'age unknown' : `age ${Math.floor(age)}`, `${Math.round(minutes)} min`]
        .filter(Boolean)
        .join(' · '),
    compareWith: (name: string) => `Compare with ${name}`,
    roleUnassigned: 'No role',
    roleUnassignedHint: 'Roles are only assigned to players with enough minutes for a profile.',
    explorerTitle: 'Roles in this position group',
    explorerThis: 'This player',
    explorerSize: (n: number) => `${n} ${n === 1 ? 'player' : 'players'}`,
    explorerTop: 'Defining metrics',
    explorerExemplars: 'Closest to the role',
    explorerUnavailable: 'Roles are not available for this view.',
    explorerError: 'Roles could not be loaded.',
    loading: 'Loading similar players',
    explorerLoading: 'Loading roles',
  },
  teams: {
    leagueTitle: 'Teams',
    leagueIntro:
      'Table by points, with how far each team is above or below the points its chances were worth (xPts).',
    finding: (
      over: { name: string; points: number },
      under: { name: string; points: number } | null,
    ) =>
      `${over.name} beat their chances by ${over.points.toFixed(1)} points${
        under ? `; ${under.name} fell short of theirs by ${under.points.toFixed(1)}` : ''
      }.`,
    findingLevel: 'No team is far from the points its chances were worth.',
    divergeLabel: (value: number) =>
      value > 0.05
        ? `${value.toFixed(1)} points above expected`
        : value < -0.05
          ? `${Math.abs(value).toFixed(1)} points below expected`
          : 'In line with expected',
    xi: {
      label: (team: string) => `${team}: the players with the most minutes in each position`,
      caption: (formation: string, matches: number) =>
        `The most-used formation (${formation}), with the player who played most minutes in each position, over ${matches} ${matches === 1 ? 'match' : 'matches'}.`,
      captionFixed:
        "The source did not record this team's formation, so the players are placed in a standard shape.",
      open: (name: string) => `Open ${name}'s profile`,
    },
    leagueErrorTitle: 'The league table could not be loaded',
    leagueErrorBody: 'The league table did not load. Try again.',
    unknownComp: 'No such competition-season.',
    columns: {
      rank: '#',
      team: 'Team',
      played: 'P',
      pts: 'Pts',
      xpts: 'xPts',
      left: 'Pts vs expected',
      gd: 'GD',
      xgd: 'xGD',
      highTurnovers: 'High turnovers',
    },
    highTurnoversHint: 'Balls won within 40 m of the opponent goal, per match',
    setPieces: {
      dangerTitle: 'How dangerous are they?',
      defendTitle: 'How do they defend them?',
      targetsTitle: 'Who are the main targets?',
      takersTitle: 'Who takes them?',
      headline: (goals: number, xg: number | null, shots: number) =>
        `${goals} ${goals === 1 ? 'goal' : 'goals'} from ${
          xg === null ? `${shots} ${shots === 1 ? 'shot' : 'shots'}` : `${xg.toFixed(1)} xG`
        }`,
      concededHeadline: (goals: number, xg: number | null, shots: number) =>
        `${goals} ${goals === 1 ? 'goal' : 'goals'} conceded from ${
          xg === null ? `${shots} ${shots === 1 ? 'shot' : 'shots'}` : `${xg.toFixed(1)} xG`
        }`,
      usualRange: (lo: number, hi: number) =>
        lo === hi
          ? `Usual range for these chances: ${lo} ${lo === 1 ? 'goal' : 'goals'}`
          : `Usual range for these chances: ${lo} to ${hi} goals`,
      xgLabel: 'xG',
      shotsLabel: 'Shots',
      rankText: (rank: number, lo: number, hi: number, side: 'for' | 'against') => {
        const word = side === 'for' ? 'most' : 'fewest';
        const place = rank === 1 ? `the ${word}` : `${ordinal(rank)} ${word}`;
        const range = lo === hi ? ordinal(lo) : `${ordinal(lo)} to ${ordinal(hi)}`;
        return `${place} (likely ${range})`;
      },
      noRankOneTeam: 'No league rank: it needs at least two teams.',
      noRankNoXg: 'No xG rank: the xG model was not applied to these matches.',
      noRank: 'No league rank is available.',
      cornerRanks: (parts: string[]) => `Corners alone: ${parts.join('; ')}.`,
      cornerXg: (text: string) => `xG ${text}`,
      cornerShots: (text: string) => `shots ${text}`,
      filterLabel: 'Which set pieces the pitches show',
      filters: {
        all: 'All',
        corner: 'Corners',
        free_kick: 'Free kicks',
        direct_free_kick: 'Direct free kicks',
        long_throw: 'Long throws',
      },
      mapTitle: { for: 'Shots taken', against: 'Shots faced' },
      mapSummary: (shots: number, goals: number, xg: number | null) =>
        `${shots} ${shots === 1 ? 'shot' : 'shots'}, ${goals} ${goals === 1 ? 'goal' : 'goals'}${
          xg === null ? '' : `, ${xg.toFixed(1)} xG`
        }`,
      noShots: {
        all: 'No set-piece shots',
        corner: 'No shots from corners',
        free_kick: 'No shots from free kicks',
        direct_free_kick: 'No direct free-kick shots',
        long_throw: 'No shots from long throws',
      },
      mapLabel: (side: 'for' | 'against', filter: string, summary: string) =>
        `${side === 'for' ? 'Shots taken' : 'Shots faced'}, ${filter.toLowerCase()}: ${summary}`,
      mapCaption: 'Circle size is xG. The goal is at the top.',
      player: 'Player',
      tableCaption: { for: 'Set pieces taken, by type', against: 'Set pieces faced, by type' },
      columns: {
        type: 'Type',
        taken: 'Taken',
        faced: 'Faced',
        shots: 'Shots',
        goals: 'Goals',
        xg: 'xG',
      },
      total: 'All set pieces',
      rest: (p: {
        penaltyShots: number;
        penaltyGoals: number;
        openGoals: number;
        ownGoals: number;
        totalGoals: number;
        totalXg: number | null;
        side: 'for' | 'against';
      }) => {
        const goals = (n: number) => `${n} ${n === 1 ? 'goal' : 'goals'}`;
        const verb = p.side === 'for' ? 'scored' : 'conceded';
        const penalties = `${goals(p.penaltyGoals)} from ${p.penaltyShots} ${p.penaltyShots === 1 ? 'penalty' : 'penalties'}`;
        const xg = p.totalXg === null ? '' : ` from ${p.totalXg.toFixed(1)} xG`;
        return `The rest: ${penalties}, ${goals(p.openGoals)} from open play and ${p.ownGoals} own ${p.ownGoals === 1 ? 'goal' : 'goals'}. In all, ${goals(p.totalGoals)} ${verb}${xg}.`;
      },
      targetsNote: 'Who shot, most xG first. Direct free kicks belong to the taker.',
      takersNote: 'Most restarts first, with what followed their deliveries.',
      coversAll: 'These lists cover all set pieces, whatever the pitches show.',
      targetLine: (shots: number, goals: number, xg: number | null) =>
        `${shots} ${shots === 1 ? 'shot' : 'shots'}, ${goals} ${goals === 1 ? 'goal' : 'goals'}${
          xg === null ? '' : `, ${xg.toFixed(1)} xG`
        }`,
      takerCounts: (t: {
        corners: number;
        free_kicks: number;
        long_throws: number;
        direct_free_kicks: number;
        direct_goals: number;
      }) =>
        [
          t.corners && `${t.corners} ${t.corners === 1 ? 'corner' : 'corners'}`,
          t.free_kicks && `${t.free_kicks} ${t.free_kicks === 1 ? 'free kick' : 'free kicks'}`,
          t.long_throws && `${t.long_throws} long ${t.long_throws === 1 ? 'throw' : 'throws'}`,
          t.direct_free_kicks &&
            `${t.direct_free_kicks} direct (${t.direct_goals} ${t.direct_goals === 1 ? 'goal' : 'goals'})`,
        ]
          .filter(Boolean)
          .join(', '),
      takerResult: (shots: number, goals: number, xg: number | null) =>
        `Deliveries led to ${shots} ${shots === 1 ? 'shot' : 'shots'}, ${goals} ${goals === 1 ? 'goal' : 'goals'}${
          xg === null ? '' : `, ${xg.toFixed(1)} xG`
        }`,
      noTargets: 'No one has shot from a delivered set piece.',
      noTakers: 'No set piece has a recorded taker.',
      loading: 'Loading set-piece shots and players',
      errorTitle: 'The set-piece shots and players did not load',
      errorBody: 'The totals above are unaffected. Try again.',
      retry: 'Try again',
    },
    pressing: {
      zoneTitle: 'Where a high turnover is won',
      zoneDiagram: (metres: number) =>
        `A pitch seen from above, own goal on the left. The last ${metres} metres in front of the opponent's goal on the right are shaded: a ball won there is a high turnover.`,
      zoneLabel: (metres: number) => `Within ${metres} m of goal`,
      ownGoal: 'Own goal',
      attackGoal: 'Opponent goal',
      funnelTitle: 'What the high turnovers led to',
      totalLabel: 'High turnovers',
      shotLabel: 'Ended in a shot',
      shareLabel: 'of them ended in a shot',
      funnelSummary: (total: number, shots: number, pct: number) =>
        `${total.toLocaleString('en-GB')} high turnovers this season; ${shots.toLocaleString('en-GB')} ended in a shot (${pct}%).`,
      perMatchTitle: 'League rank, per match',
    },
    leftHint:
      'Points won minus expected points (xPts). Positive (▲) = the team won more points than its chances were worth; negative (▼) = fewer.',
    over: 'above expected',
    under: 'below expected',
    headerErrorTitle: 'This team could not be loaded',
    headerErrorBody: 'This team did not load. Try again.',
    rankLine: (rank: number | null, of: number) =>
      rank === null ? `${of} teams` : `${ordinal(rank)} of ${of}`,
    matchesLine: (n: number) => `${n} ${n === 1 ? 'match' : 'matches'}`,
    seasonLabel: 'Seasons',
    tabsLabel: 'Team sections',
    tabs: {
      overview: 'Overview',
      insights: 'Insights',
      whatif: 'What-if',
      investigate: 'Investigate',
    },
    windowLabel: 'Matches in this table',
    windows: { last_5: 'Last 5', last_10: 'Last 10', season: 'Season' },
    cardTitles: {
      points_left: 'Points versus expected',
      hero_kpis: 'Where the team stands out',
      gd_bridge: 'From expected to actual goal difference',
      xpts_by_match: 'Expected points by match',
      weak_positions: 'Position strength',
      team_style: 'Style of play',
      team_pressing: 'Pressing',
      set_pieces: 'Set pieces',
      actions: 'Recommended actions',
    } as Record<string, string>,
    cardIntro: {
      gd_bridge:
        'Starts from the goal difference the chances were worth, then shows what finishing and goalkeeping added or took away.',
      xpts_by_match:
        'Points the team would typically win from the chances in each match, next to the points it won. A gap means luck or finishing, not just form.',
      weak_positions:
        "Each position group scored from its players' figures, weighted by minutes. A low score marks where the squad is thinnest.",
      team_style:
        'How the team plays, ranked against the rest of the league. Read each bar as a position in the table, not as good or bad.',
      team_pressing:
        'How hard the team presses (PPDA), and how often that wins the ball close to goal. Ranked per match against the rest of the league.',
      actions:
        'Each action is a rule applied to the figures on this page, written in plain words, with what to check next.',
      set_pieces:
        'Free kicks count from the attacking half, throw-ins only when thrown into the box, and penalties are separate. Goals swing too much to rank, so only shots and xG are ranked.',
    } as Record<string, string>,
    style: {
      field_tilt:
        'Share of final-third passes made by this team. Above 50% means it attacks more than it defends.',
      directness:
        'How much of the ball’s movement goes straight towards goal. Higher means a more direct route.',
      ppda: 'Passes the opponent makes before this team tries to win the ball. Lower means harder pressing.',
      npxg_per_shot:
        "Average quality of the team's shots, penalties left out. Higher means better chances.",
      xt_for: "How much danger the team's passes and runs create. Higher means more threat.",
      high_turnovers:
        "Times a match the team won the ball in open play within 40 m of the opponent's goal.",
      high_turnover_shots: 'Of those, the ones the team went on to shoot from.',
    } as Record<string, string>,
    cardFailedTitle: 'This card could not be built',
    cardFailedBody: 'The other cards are unaffected.',
    cardMissing: 'The server did not return this card.',
    cardRetry: 'Try again',
    headline: {
      unit: 'pts',
      summary: (pts: number, xpts: number, rank: number | null, of: number) =>
        `${pts} points from chances worth ${xpts.toFixed(1)} xPts${
          rank === null ? '' : `; ${ordinal(rank)} of ${of} by xPts`
        }.`,
    },
    hero: {
      rank: (rank: number, of: number) => `${ordinal(rank)} of ${of}`,
    },
    waterfall: {
      label: (title: string, total: number) => `${title}: ${signed(total)} goals in total`,
      tableNote: 'Each bar adds to the one before; the last bar is the actual goal difference.',
      colStep: 'Step',
      colChange: 'Change (goals)',
      colRunning: 'Running total',
      point: (label: string, value: number, end: number, total: boolean) =>
        total
          ? `${label}: ${signed(value)} goals`
          : `${label}: ${signed(value)} goals, running total ${signed(end)}`,
    },
    xpts: {
      caption: 'Expected points by match',
      opponent: 'Opponent',
      result: 'Result',
      pts: 'Pts',
      xpts: 'xPts',
      left: 'Pts vs exp.',
      home: 'H',
      away: 'A',
      dropoff: 'Sharp drop in expected points at this match',
      dropoffMark: 'drop',
      windowLine: (window: string, ptsVsExp: number) =>
        `${window ? `${window[0]?.toUpperCase()}${window.slice(1)}: ` : ''}${signed(ptsVsExp)} pts vs expected (positive = over-performance)`,
    },
    weak: {
      explain:
        'The score is a minutes-weighted percentile: each player counts in proportion to the minutes played, ranked against players in the same position.',
      statusKey:
        'Strong means clearly above the league norm, Typical means around it, Weak means clearly below it.',
      status: { weak: 'Weak', typical: 'Typical', strong: 'Strong' },
      outlier: 'Stands out from the squad',
      percentile: (p: number) => `${ordinal(Math.round(p))} percentile`,
      minutes: (m: number) => `${Math.round(m)} min`,
      find: (label: string) => `Find ${label.toLowerCase()} players`,
      findAria: (label: string) =>
        `Find ${label.toLowerCase()} players: a search already filtered to this position`,
      targetsTitle: 'Suggested targets',
      targetsNote:
        'From other teams in this competition, ranked by the same key-metric percentiles as the group.',
      targetMeta: (percentile: number, minutes: number) =>
        `${ordinal(Math.round(percentile))} percentile · ${Math.round(minutes)} min`,
      noTargets: 'No player from another team has enough minutes and figures to be listed here.',
      pickerAria: (label: string) => `Which ${label.toLowerCase()} targets to show`,
      allRound: 'All-round',
      byRating: 'By rating',
      /** Said once when a group is scored by its position rating, which is not a percentile. */
      ratingExplain:
        'Centre-backs and midfielders are the exception: their score is the position rating, out of 100, not a percentile.',
      rating: (score: number) => `Rating ${Math.round(score)}`,
      ratingMeta: (score: number, minutes: number) =>
        `Rating ${Math.round(score)} · ${Math.round(minutes)} min`,
      ratedAmong: (pool: string) => `Rated among ${pool}`,
      ratingNote:
        'From other teams in this competition, ordered by their position rating, out of 100.',
      mix: 'Mix of types',
      mixNote:
        'From other teams in this competition. Players are ranked within each type, then ordered by their best place in any type. The type score is a weighted average of the percentiles that type uses.',
      typeNote:
        'From other teams in this competition, ranked by a weighted average of the percentiles this type uses.',
      playerType: (type: string) => `Type: ${type}`,
      typeMeta: (score: number, minutes: number) =>
        `Type score ${Math.round(score)} · ${Math.round(minutes)} min`,
      typeSearch: (type: string) => `Open the ${type.toLowerCase()} search`,
    },
    actions: {
      risk: 'Address',
      opportunity: 'Opportunity',
      positive: 'Good sign',
      evidence: 'Evidence',
      seeEvidence: 'See evidence',
      scout: 'Scout players',
      dispositionNote:
        'Done and dismissed marks are saved in this browser only (see the shortlist page to export them).',
      markDone: 'Mark done',
      dismiss: 'Dismiss',
      undo: 'Undo',
      handledTitle: (n: number) => `Handled actions (${n})`,
      stateDone: 'Done',
      stateDismissed: 'Dismissed',
      evidenceChanged: 'The figures behind this action have changed since you handled it.',
      why: 'Why it matters',
      explain: 'What this means',
      next: 'What to look at next',
      terms: 'Terms used',
      useful: 'Useful',
      notUseful: 'Not useful',
      usefulAria: (title: string) => `Mark "${title}" as useful`,
      notUsefulAria: (title: string) => `Hide "${title}" as not useful`,
      hiddenTitle: (n: number) => `Hidden by you (${n})`,
      showAgain: 'Show again',
      feedbackNote:
        'Thumbs stay on this device. A thumbs-down hides the action for you; it does not change any figure.',
    },
    whatIf: {
      title: 'What-if',
      body: 'The squad lab estimates what adding a shortlisted player is worth to this team in expected goals. It opens with this team already chosen.',
      cta: 'Open in Squad lab',
    },
    heroStatsLabel: 'Headline figures',
    glance: {
      title: 'Season at a glance',
      record: 'Record',
      recordValue: (w: number, d: number, l: number) => `${w}-${d}-${l}`,
      recordNote: 'Won, drawn, lost',
      goals: 'Goals for and against',
      goalsValue: (gf: number, ga: number) => `${gf} for, ${ga} against`,
      chances: 'Chances for and against',
      chancesValue: (xf: number, xa: number) => `${xf.toFixed(1)} for, ${xa.toFixed(1)} against`,
      topScorer: 'Top scorer',
      topCreator: 'Top creator',
      scorerValue: (n: number) => `${n} ${n === 1 ? 'goal' : 'goals'}`,
      creatorValue: (n: number) => `${n} ${n === 1 ? 'assist' : 'assists'}`,
      none: 'Nobody yet',
    },
    heroNoData: 'The season figures could not be loaded; the cards below may still work.',
    investigate: {
      title: 'Investigate',
      body: 'Ask where the season changed and watch Scout Desk query the match data step by step. It scans the match-by-match series, checks the stretch it flags, then answers; every figure in the answer comes from those results.',
      questionLabel: 'What should it look into? (optional)',
      questionPlaceholder: 'Where did the season change?',
      start: 'Investigate',
      cancel: 'Stop',
      running: 'Investigating',
      stepsLabel: 'Steps taken',
      stepOk: 'done',
      stepFailed: 'failed',
      cancelled: 'Stopped. The steps above ran; no answer was written.',
      failed: 'The investigation could not be reached. Try again in a minute.',
      throttled: 'Investigations are limited to two a minute. Try again shortly.',
      noAnswer: 'The stream ended without an answer.',
      caveatLabel: 'Limits on this answer',
      unavailable: (reason: string) => `AI is off: ${reason}`,
      suggestions: INVESTIGATE_STARTERS,
    },
  },
  methods: {
    title: 'How it works',
    description:
      'Where the data comes from, how well the expected goals model works, how much data a metric needs, and how the assistant is checked.',
    intro:
      'What the numbers are built from, how far to trust them, and how the assistant is tested. The figures on this page come from the same data and code as the rest of ScoutLens.',
    sectionsLabel: 'On this page',
    notAvailable: 'n/a',
    data: {
      title: 'Where the data comes from',
      intro:
        'ScoutLens reads StatsBomb Open Data: free, event-by-event data for football matches. It shows analysis of that data, never the events themselves.',
      tableLabel: 'Matches per competition and season',
      competition: 'Competition and season',
      claimed: 'Source says',
      listed: 'Listed',
      retrieved: 'Loaded',
      gapNote:
        'Where fewer matches loaded than the source claims, the season has gaps and every figure is built from the matches that loaded.',
      age: (pct: number, withAge: number, players: number) =>
        `Ages come from Wikidata and are known for ${pct.toFixed(1)}% of players (${withAge} of ${players}). A missing age stays missing.`,
      attribution: 'Data provided by StatsBomb',
      modelNote: 'Expected goals and expected threat are ScoutLens models, not StatsBomb figures.',
      unavailableTitle: 'Coverage could not be loaded',
      unavailableBody: 'The data summary did not load. Reload the page to try again.',
    },
    xg: {
      title: 'The expected goals model',
      intro: (nTrain: number, mTrain: number, nValid: number, nTest: number, mTest: number) =>
        `Expected goals (xG) is the chance that a shot scores, from 0 to 1, given where and how it was taken. ScoutLens trained its own model on ${nTrain.toLocaleString('en-GB')} shots from ${mTrain} matches, tuned it on ${nValid.toLocaleString('en-GB')} more, and scored it on ${nTest.toLocaleString('en-GB')} shots from ${mTest} matches it had not seen. StatsBomb's own xG is shown as the yardstick.`,
      finding: (winner: string, logLoss: number, yardstick: string, yardstickLogLoss: number) =>
        `ScoutLens uses the ${winner} model (log loss ${logLoss.toFixed(3)}). ${yardstick} scores ${yardstickLogLoss.toFixed(3)} on the same shots.`,
      tableLabel: 'Scores on the test shots, by model',
      tableNote: 'Lower is better for log loss and Brier score. Higher is better for AUC.',
      model: 'Model',
      logLoss: 'Log loss',
      brier: 'Brier score',
      auc: 'AUC',
      meanPred: 'Average xG',
      goalRate: 'Goal rate',
      used: 'Used in ScoutLens',
      models: {
        logistic_regression: 'Logistic regression',
        xgboost: 'XGBoost',
        statsbomb_xg: "StatsBomb's xG",
      } as Record<string, string>,
      calibrationTitle: 'Does a 10% chance score about 10% of the time?',
      calibrationIntro:
        'The test shots are sorted from least to most likely and cut into ten equal groups. Each point is one group: the average chance the model gave, across, against how often those shots scored, up. A point on the dashed diagonal means the model was right on average.',
      xAxis: 'Average xG in the group',
      yAxis: 'Share that scored',
      diagonal: 'A perfect model',
      chartLabel: (models: string) =>
        `Calibration of ${models}: average xG against share of shots that scored, ten groups each`,
      binRow: (group: number) => `Group ${group}`,
      binTip: (model: string, predicted: number, observed: number) =>
        `${model}: xG ${predicted.toFixed(3)}, scored ${(observed * 100).toFixed(1)}%`,
      unavailable: 'The expected goals scores are not available.',
    },
    models: {
      title: 'The models',
      intro:
        'Eight models were built and tested. Six feed the numbers in the app; the finishing model and the neural network did not earn a place. Similar players and roles are tested by whether they find the same player, or the same groups, again. The others are scored on matches they never saw, with a 95% interval, against a simpler model on the same matches. Expected threat (xT) is a grid counted from the season, not a trained model, so it has no card here.',
      finding:
        'Several benchmarks ended with the simpler model shipping, and that is on record as well.',
      cardLink: 'Model card on GitHub',
      cardNote: 'Details, limitations and licence notes for every model are in its model card.',
      verdictLabel: 'Outcome',
      pairedTitle: 'Paired differences',
      pairedNote:
        'Each line is one model minus another, on the same resamples. An interval that excludes zero is a real difference; one that includes zero is not.',
      distinct: 'Differs from zero',
      notDistinct: 'Not distinguishable from zero',
      curveTitle: 'Learning curve',
      curveNote: (direction: string) =>
        `Shaded bands are one standard deviation across repeats. ${direction}`,
      lowerBetter: 'Lower is better.',
      higherBetter: 'Higher is better.',
      tableLabel: (name: string) => `${name}: results with 95% intervals`,
      colModel: 'Model',
      roleCount: (n: number) => `${n} roles`,
      colRange: 'Range',
      curveLabel: (name: string) => `Learning curve of ${name}`,
      curveTable: (name: string) => `Learning curve values of ${name}`,
      list: {
        xg: {
          title: 'Expected goals (xG)',
          what: 'The chance a shot scores, from where and how it was taken.',
          verdict:
            'Logistic regression ships. A tuned XGBoost is not distinguishable from it, and StatsBomb’s own xG is only slightly better on these shots.',
        },
        xgot: {
          title: 'Post-shot expected goals (xGOT)',
          what: 'The chance an on-target shot scores, given where in the goal it went. It drives the goalkeeper and shot-placement figures.',
          verdict:
            'The placement features beat shot context alone by a margin whose interval excludes zero.',
        },
        shrinkage: {
          title: 'Shrinkage (empirical Bayes)',
          what: 'Pulls a player’s noisy rate toward their position’s average, by how much play there is, and gives a range instead of a single number.',
          verdict:
            'Shrunk values predict a player’s other matches better for all 43 metrics that use them, and the Squad lab range now covers what it states. Metrics that did not improve keep their raw value.',
        },
        finishing: {
          title: 'Finishing skill (hierarchical)',
          what: 'Asks whether players differ in how well they finish beyond the chances they get.',
          verdict:
            'No. Once xG and position are in, a player effect adds nothing measurable in one season, so ScoutLens does not rank finishing skill.',
        },
        vaep: {
          title: 'Action values (VAEP)',
          what: 'Values every pass, carry and tackle by how it changes the chance of scoring and conceding in the next ten actions. Written in this repository.',
          verdict:
            'Boosting beats logistic regression. VAEP is not steadier than expected threat for passes and carries, and the model card says so.',
        },
        nn: {
          title: 'Neural network benchmark (PyTorch)',
          what: 'A transformer over the same actions, folds and labels as VAEP, to test whether deep learning earns its place at this data size.',
          verdict:
            'It does not: worse than XGBoost on both targets with intervals that exclude zero, and about nine times the training cost. XGBoost ships.',
        },
        similarity: {
          title: 'Similar players',
          what: 'Does the ranking find a player’s own other half-season among the whole position group? Eight scorers were compared.',
          verdict:
            'Whitening by the player’s own game-to-game noise finds the same player more often than the key-metric weighting did, and now powers the Similar page.',
        },
        roles: {
          title: 'Player roles',
          what: 'k-means clusters of each position’s profile, named by a person. Checked for stability and for how soft the boundaries are.',
          verdict:
            'Some groups are stable and some are loose; read a role as a region, not a box. The model card compares each group with a noise reference.',
        },
      } as Record<string, { title: string; what: string; verdict: string }>,
    },
    reliability: {
      title: 'How much data a metric needs',
      intro: (targetR: number, seasonMinutes: number) =>
        `A per-90 figure from a few matches is mostly luck. To measure how much, each player's matches were split into odd and even games and the two halves compared: where they agree, the metric is stable. The last column is the minutes of play after which a per-90 reaches a reliability of ${targetR.toFixed(1)}. A league season has at most ${seasonMinutes.toLocaleString('en-GB')} minutes, so a metric that needs more is mostly luck within one season.`,
      tableLabel: 'Reliability of each metric',
      metric: 'Metric',
      players: 'Players',
      r: 'Agreement (r)',
      minutes: 'Minutes to be reliable',
      notMeasured: 'Not measured',
      luckHeavy: 'More than a season',
      loading: 'Loading the reliability table',
      empty: 'There are no reliability figures for this data yet.',
      errorTitle: 'The reliability table did not load',
      errorBody: 'Try again in a moment.',
      retry: 'Try again',
    },
    honest: {
      title: 'How the assistant is kept honest',
      intro:
        'The assistant never writes a number itself. It is handed a list of facts, each with an id, and can only point at them. Five checks stand between the model and the screen.',
      stepsLabel: 'The five checks, in order',
      steps: [
        {
          title: 'Facts with ids',
          body: 'Every figure the assistant may use is looked up from the data first and given an id, together with who it is about and where it came from.',
        },
        {
          title: 'Placeholders',
          body: 'Where a number belongs, the model writes the id of a fact, never the number. The page fills in the value and shows its evidence on hover.',
        },
        {
          title: 'Validator',
          body: 'The reply is rejected if it holds a typed or spelled-out number, or an id that does not exist. The model gets one chance to repair it.',
        },
        {
          title: 'Number check',
          body: 'After the values are filled in, every number in the text must appear in the facts the assistant was given.',
        },
        {
          title: 'Template fallback',
          body: 'If any check fails, ScoutLens shows a plain sentence built from the data instead. With AI switched off, this is the normal path.',
        },
      ],
    },
    evals: {
      title: 'How the assistant is tested',
      intro: (questions: number) =>
        `A fixed set of ${questions} questions is put to the assistant after every change to its prompts or tools. Three figures must be zero for a change to pass: invented numbers, forbidden phrases and questions that could not run.`,
      tableLabel: 'Eval results by run',
      measure: 'Measure',
      mustBeZero: 'Must be 0',
      byCategory: 'By type of question',
      category: 'Type',
      questions: 'Questions',
      aiAnswers: 'AI answers',
      fallbacks: 'Plain sentences',
      refusals: 'Refused',
      toolF1: 'Tool F1',
      runLabel: (label: string, date: string) => `${label}, ${date}`,
      labels: {
        live: 'Live',
        'offline, scripted': 'Offline, scripted',
        'offline, recorded': 'Offline, recorded',
      } as Record<string, string>,
      note: 'A live run calls the model, so on a free plan rate limits send some questions to the plain-sentence fallback. An offline run replays scripted replies through the same checks: it shows the checks hold, not how good the model is.',
      measures: {
        invented_number_rate: 'Invented numbers',
        forbidden_rate: 'Forbidden phrases',
        errors: 'Questions that could not run',
        validator_first_pass_rate: 'Passed the validator first time',
        validator_after_repair_rate: 'Passed after one repair',
        tool_selection_f1: 'Right data looked up (F1)',
        argument_accuracy: 'Right arguments to the lookup',
        fact_recall: 'Expected facts in the answer',
        fallback_rate: 'Answered with the plain sentence',
        ai_answers: 'AI answers',
        refusals: 'Refused before any model call',
      } as Record<string, string>,
      empty: 'No eval results have been recorded yet.',
    },
    speed: {
      title: 'Speed and accessibility',
      intro: (date: string) =>
        `Measured on ${date} on a laptop against the real data. It shows what the code costs, not what a hosting plan will deliver.`,
      cached: 'Repeat request, median',
      cachedValue: (lo: number, hi: number) => `${lo} to ${hi} ms`,
      cold: 'Slowest 1 in 100 first requests',
      coldValue: (lo: number, hi: number) => `${lo} to ${hi} ms`,
      failed: 'Failed requests',
      accessibility: 'Accessibility score',
      bestPractices: 'Best practices score',
      seo: 'SEO score',
      scoreNote: (pages: string) => `Lighthouse, on ${pages}.`,
      more: 'Full measurements and how to repeat them',
    },
    decisions: {
      title: 'Decisions',
      intro:
        'The choices behind these numbers are written down, with the options that were turned down.',
      list: [
        { file: '0002-duckdb-read-only-store', title: 'DuckDB as a read-only store' },
        { file: '0004-sse-replay-and-ndjson', title: 'Streaming the replay and the assistant' },
        {
          file: '0005-xg-model-export',
          title: 'Our own xG model, run only when the data is built',
        },
        { file: '0006-placeholder-grounding', title: 'Placeholders and the number check' },
        { file: '0007-licence-posture-public-demo', title: 'Licence posture of the public demo' },
        { file: '0008-data-scope-pl1516', title: 'One season first, more by configuration' },
        { file: '0010-wikidata-age-enrichment', title: 'Player age from Wikidata' },
        {
          file: '0011-llm-providers-and-budget',
          title: 'AI providers, free-tier limits and the budget',
        },
      ],
      openLabel: (title: string) => `${title} (opens the decision record)`,
    },
  },
  positions: {
    GK: 'Goalkeeper',
    CB: 'Centre-back',
    FB: 'Full-back',
    DM_CM: 'Midfielder',
    AM_W: 'Attacking mid / winger',
    ST: 'Striker',
  },
  squadLab: {
    title: 'Squad lab',
    intro:
      'Put a shortlisted player in a slot and see what the change is worth in expected goals for. An estimate, not a forecast.',
    teamLabel: 'Team',
    pickTeam: 'Choose a team',
    noTeamTitle: 'Choose a team to start',
    noTeamBody: 'The squad lab needs a team: pick one above, or open it from a team page.',
    teamUnknownTitle: 'That team has no line-up',
    teamUnknownBody: 'The team or competition-season in the link is not in this database.',
    formationLabel: (formation: string) => `Formation ${formation}`,
    slotEmpty: 'No player',
    slotAssigned: (name: string) => `In: ${name}`,
    trayTitle: 'Shortlist',
    trayEmptyTitle: 'Your shortlist is empty',
    trayEmptyBody: 'Add players to your shortlist first, then bring them here.',
    traySearchLabel: 'Search a player to shortlist',
    traySearchPlaceholder: 'Search a player',
    traySearchAction: 'Search',
    exampleAction: 'Try an example swap',
    exampleTag: 'Example',
    assignLabel: (name: string) => `Assign ${name} to slot`,
    assignPlaceholder: 'Assign to slot',
    unassign: 'Remove from slot',
    alreadyAt: (team: string) => `Already at ${team}`,
    fromLinkTitle: 'From the link',
    fromLinkLoading: 'Loading the players in this link',
    fromLinkError: (n: number) =>
      n === 1
        ? 'One player in this link could not be loaded.'
        : `${n} players in this link could not be loaded.`,
    fromLinkPending: (n: number) =>
      n === 1
        ? 'This link has one player waiting. Choose a team to place them.'
        : `This link has ${n} players waiting. Choose a team to place them.`,
    addToShortlist: (name: string) => `Add ${name} to shortlist`,
    addToShortlistShort: 'Add to shortlist',
    dragHandle: (name: string) => `Drag ${name} onto a slot`,
    announce: {
      pickedUp: (name: string) => `Picked up ${name}.`,
      over: (name: string, slot: string) => `${name} is over the ${slot} slot.`,
      dropped: (name: string, slot: string) => `${name} assigned to the ${slot} slot.`,
      cancelled: (name: string) => `Dragging ${name} cancelled.`,
    },
    slidersTitle: 'Assumptions',
    minutesShare: 'Minutes share',
    minutesShareHint: "Share of the slot's minutes the incoming player plays.",
    finishing: 'Finishing regresses',
    finishingHint: 'On: use expected goals instead of goals scored.',
    adjustment: 'League adjustment',
    adjustmentHint: 'Scales the whole change; below 1 discounts a stronger or weaker league.',
    estimateTitle: 'Estimate',
    badge: 'Estimate',
    chooseSlotBody: 'Assign a shortlisted player to a slot to see the estimate.',
    slotNoPlayer: 'This slot has no current player in the data, so there is nobody to replace.',
    loading: 'Working out the estimate',
    errorTitle: 'The estimate could not be made',
    lineupErrorTitle: 'The line-up could not be loaded',
    errorBody: 'This did not load. Try again.',
    retry: 'Try again',
    unavailableTitle: 'No estimate for this swap',
    perMatch: (value: string) => `${value} xG for per match`,
    seasonGoals: (value: string, matches: number) => `${value} goals over ${matches} matches`,
    teamNow: (current: string, projected: string) =>
      `Team xG for per match: ${current} now, ${projected} after`,
    range: (low: string, high: string) => `Range ${low} to ${high} goals over the season`,
    xgAgainst: 'xG against',
    assumptionsTitle: 'Assumptions',
    swapLine: (out: string, incoming: string) => `${incoming} in for ${out}`,
  },
  shortlist: {
    title: 'Shortlist',
    intro: 'Players you are tracking. Everything here is saved in this browser only.',
    empty: 'Your shortlist is empty',
    emptyAction: 'Find players',
    boardLabel: 'Shortlist board',
    columns: {
      watching: 'Watching',
      analysing: 'Analysing',
      recommended: 'Recommended',
      rejected: 'Rejected',
    } as Record<string, string>,
    columnEmpty: 'No players here.',
    dragHandle: (name: string) =>
      `Move ${name}. Press space to pick up, arrow keys to change column, space to drop.`,
    moveTo: 'Stage',
    remove: (name: string) => `Remove ${name} from the shortlist`,
    edit: (name: string) => `Edit ${name}`,
    removed: (name: string) => `Removed ${name} from the shortlist`,
    moved: (name: string, column: string) => `Moved ${name} to ${column}`,
    startBody:
      'The top non-penalty scorers this season. Add them and move them between stages as you decide.',
    startAction: 'Start with these',
    startedToast: 'Added three players to the shortlist',
    notes: 'Notes',
    notesPlaceholder: 'Why this player?',
    tags: 'Tags',
    tagPlaceholder: 'Add a tag, press Enter',
    removeTag: (tag: string) => `Remove tag ${tag}`,
    viewProfile: 'Profile',
    views: { label: 'Shortlist view', board: 'Board', shadow: 'Shadow team' },
    shadow: {
      emptyTitle: 'No players to place yet',
      emptyBody: 'Add players to your shortlist first, then build a shadow team from them.',
      formationLabel: 'Formation',
      formationNote: 'Changing it keeps players in slots that exist in the new shape.',
      slotEmpty: 'Empty',
      pickSlot: 'Choose a slot on the pitch to see and rank its players.',
      slotPanel: (slot: string) => `${slot}, ranked players`,
      slotPanelEmpty: 'Nobody here yet. Drag a player onto the slot, or use Assign to slot.',
      choice: (n: number) => (n === 1 ? 'First' : n === 2 ? 'Second' : 'Third'),
      moveUp: (name: string) => `Rank ${name} higher`,
      moveDown: (name: string) => `Rank ${name} lower`,
      removeFromSlot: (name: string) => `Take ${name} out of this slot`,
      tryInLab: (name: string) => `Try ${name} in Squad lab`,
      tryInLabShort: 'Try in Squad lab',
      slotFull: (slot: string, max: number) =>
        `${slot} already has ${max} players. Take one out first.`,
      sourceTitle: 'Shortlisted players',
      assignLabel: (name: string) => `Assign ${name} to slot`,
      assignPlaceholder: 'Assign to slot',
      unassign: 'Take out of slot',
      dragHandle: (name: string) => `Drag ${name} onto a slot`,
      announce: {
        pickedUp: (name: string) => `Picked up ${name}.`,
        over: (name: string, slot: string) => `${name} is over the ${slot} slot.`,
        dropped: (name: string, slot: string) => `${name} placed in the ${slot} slot.`,
        cancelled: (name: string) => `Dragging ${name} cancelled.`,
      },
    },
    ratingLabel: (n: number) => `Rating, ${n} of 5`,
    ratingUnrated: 'Rating, not rated',
    ratingPip: (n: number) => `${n} of 5`,
    minutes: (m: number) => `${Math.round(m)} min`,
    announce: {
      pickedUp: (name: string, column: string) => `Picked up ${name} from ${column}.`,
      over: (name: string, column: string) => `${name} is over ${column}.`,
      dropped: (name: string, column: string) => `${name} moved to ${column}.`,
      cancelled: (name: string) => `Move of ${name} cancelled.`,
    },
    storage: {
      memoryOnly:
        'This browser is blocking storage, so your shortlist is kept in memory only and will be lost when you close the tab. Export it to keep a copy.',
      unreadable:
        'The saved shortlist could not be read, so the board started empty. Your next change replaces what was saved.',
    },
    transfer: {
      title: 'Export and import',
      export: 'Export shortlist',
      import: 'Import shortlist',
      importHint: 'Importing replaces your current shortlist.',
      importErrors: 'The file was not imported:',
      imported: (n: number) => `Imported ${n} players.`,
      filename: 'scoutlens-shortlist.json',
    },
  },
  report: {
    title: 'Player report',
    metaTitle: (name: string, comp: string) => `${name} scouting report, ${comp}`,
    save: 'Save as PDF',
    saveHint: 'Choose Save as PDF as the printer.',
    summary: 'Summary',
    points: { type: 'Type', stands_out: 'Stands out', worry: 'Worry about', certainty: 'How sure' },
    age: (years: number) => `age ${years}`,
    minutes: (n: number) => `${n.toLocaleString('en-US')}\u00a0min`,
    matches: (n: number) => `${n} ${n === 1 ? 'match' : 'matches'}`,
    npGoals: (n: number) => `${n} non-penalty ${n === 1 ? 'goal' : 'goals'}`,
    assists: (n: number) => `${n} ${n === 1 ? 'assist' : 'assists'}`,
    peers: {
      GK: 'goalkeepers',
      CB: 'centre-backs',
      FB: 'full-backs',
      DM_CM: 'central midfielders',
      AM_W: 'attacking midfielders and wingers',
      ST: 'strikers',
    },
    against: (pool: number, peers: string) =>
      pool > 0 ? `Against ${pool} ${peers}` : `Against other ${peers}`,
    estimates: (pool: number, peers: string) =>
      pool > 0 ? `Estimates against ${pool} ${peers}` : `Estimates against other ${peers}`,
    figures: 'Figures',
    totals: 'Season totals',
    themes: {
      scoring: 'Scoring',
      creating: 'Creating',
      passing: 'Passing',
      carrying: 'Carrying',
      defending: 'Defending',
      air: 'In the air',
      pressing: 'Pressing',
      saving: 'Shot-stopping',
    },
    columns: {
      metric: 'Metric',
      percentile: 'Pctl',
      percentileLong: 'Percentile',
      range: '80% range',
      figure: 'Per 90 or %',
      total: 'Season total',
    },
    range: (lo: number, hi: number) => `${lo} to ${hi}`,
    rangeNone: 'none',
    noRank: 'n/a',
    estimateLabel: (label: string) => `${label}, estimate`,
    raw: (value: string) => `raw ${value}`,
    inTotal: (value: string) => `${value} in total`,
    conceded: (n: number) => `${n} ${n === 1 ? 'goal' : 'goals'} conceded`,
    maps: { shot_map: 'Shots', heatmap: 'Touches', shots_faced: 'Shots on target faced' },
    shotsLeftOff: (n: number, goals: number) =>
      `${n} ${n === 1 ? 'shot' : 'shots'} from beyond halfway left off${goals ? `, including ${goals} ${goals === 1 ? 'goal' : 'goals'}` : ''}.`,
    similar: 'Most similar players',
    similarNone: 'No similar players are listed.',
    failedNames: {
      report_metrics: 'figures table',
      shot_map: 'shot map',
      heatmap: 'touch map',
      shots_faced: 'shots faced map',
    },
    cardFailed: (name: string) => `The ${name} could not be built.`,
    howToRead: 'How to read this.',
    readingNote:
      'A percentile ranks a figure within the position group: 90 is ahead of about 90 in 100, and for fouls, being dribbled past or being dispossessed, fewer ranks higher. The 80% range is where the rank would most likely fall with more football behind it. A percentile outside its range was probably flattered or hurt by luck. Minutes under a name mark a figure that needs more of them to be steady.',
    estimateNote: '~ marks an estimate.',
    dataWindow: 'Data window',
    window: (comp: string, ingested: number | null, claimed: number | null) =>
      ingested === null ? comp : `${comp}: ${ingested} of ${claimed ?? ingested} matches loaded`,
    builtAt: (v: string, d: string) => `Data version ${v}, built ${d}`,
    generated: (d: string) => `Generated ${d}`,
    loadError: 'The report could not be built.',
  },
  matches: {
    title: 'Matches',
    intro:
      'Pick a match to relive it event by event, with the score, expected goals and momentum building as it goes.',
    empty: 'No matches are loaded for this competition-season.',
    loadError: 'The match list could not be loaded.',
    disabledTitle: 'Replay is switched off',
    disabledBody:
      'This deployment has the replay stream turned off, so the match cannot be played back.',
    teamFilter: 'Team',
    allTeams: 'All teams',
    gameweek: (n: number) => `Gameweek ${n}`,
    noGameweek: 'Other matches',
    gameweekDates: (from: string, to: string) => (from === to ? from : `${from} to ${to}`),
    filterEmpty: 'This team has no matches in the competition-season.',
    stripLabel: (home: string, hs: number | null, as: number | null, away: string, date: string) =>
      hs === null || as === null
        ? `Replay ${home} v ${away}, ${date}`
        : `Replay ${home} ${hs}, ${away} ${as}, ${date}`,
    versus: 'v',
    watch: 'Watch',
    showing: (shown: number, total: number) => `Showing ${shown} of ${total} matches`,
    showEarlier: 'Show earlier gameweeks',
    listLabel: (group: string) => `Matches, ${group}`,
    count: (shown: number) => `${shown} ${shown === 1 ? 'match' : 'matches'}`,
  },
  replay: {
    title: (home: string, away: string) => `${home} v ${away}`,
    subtitle: (date: string, stage: string | null, week: number | null = null) =>
      [week === null ? null : `Gameweek ${week}`, date, stage].filter(Boolean).join(', '),
    fullTime: {
      title: 'Full-time stats',
      intro: 'How the whole match went, side by side. A longer bar is the side with more.',
      unavailable: 'Full-time stats are not available for this match.',
      sideLabel: (home: string, away: string) => `Full-time stats, ${home} against ${away}`,
      na: 'n/a',
      possessionNote: 'Share of passes is each side’s share of all passes, not time on the ball.',
      cardsLabel: 'Cards',
      yellow: (n: number) => `${n} yellow ${n === 1 ? 'card' : 'cards'}`,
      red: (n: number) => `${n} red ${n === 1 ? 'card' : 'cards'}`,
      rows: {
        xg: 'Expected goals (xG)',
        npxg: 'Expected goals without penalties',
        shots: 'Shots',
        shotsOnTarget: 'Shots on target',
        bigChances: 'Big chances',
        possession: 'Share of passes',
        passes: 'Passes',
        passPct: 'Pass accuracy',
        finalThird: 'Passes in the final third',
        corners: 'Corners',
        fouls: 'Fouls',
        offsides: 'Offsides',
        saves: 'Saves',
        defensive: 'Tackles and interceptions won',
        xt: 'Threat created (xT)',
      },
      rowValue: (label: string, home: string, away: string) => `${label}: ${home} to ${away}`,
    },
    controlsLabel: 'Replay controls',
    play: 'Play',
    pause: 'Pause',
    restart: 'Replay from the start',
    retry: 'Try again',
    speedLabel: 'Speed',
    speedOption: (n: number) => `${n}×`,
    scrubLabel: 'Match clock',
    scrubValue: (clock: string) => `at ${clock}`,
    clockLabel: 'Match clock',
    moments: {
      title: 'Key moments',
      unavailable: 'Key moments could not be loaded. The rest of the page still works.',
      empty:
        'No goals or big chances to show for this match. You can still watch the full match below.',
      filtersLabel: 'Filter moments',
      filters: {
        all: 'All',
        goal: 'Goals',
        counter: 'Counter-attacks',
        high_win: 'Won high',
        set_piece: 'Set pieces',
        big_chance: 'Big chances',
      },
      listLabel: 'Moments',
      origins: {
        penalty: 'Penalty',
        direct_free_kick: 'Direct free kick',
        corner: 'Corner',
        free_kick: 'Free kick',
        long_throw: 'Long throw-in',
        counter: 'Counter-attack',
        high_win: 'Won high',
        build_up: 'Patient build-up',
        open_play: 'Open play',
      },
      bigChance: 'Big chance',
      goal: 'GOAL',
      ownGoal: 'Own goal',
      /** On the pitch, as the ball goes in and beside whoever lost it. */
      goalWord: 'GOAL',
      ownGoalWord: 'OWN GOAL',
      lostTag: (name: string) => `${name} loses it`,
      /** The team line of an own goal's row: the name above it plays for the other side. */
      forTeam: (team: string) => `For ${team}`,
      unknownPlayer: 'A player',
      score: (home: string, hs: number, as: number, away: string) => `${home} ${hs}-${as} ${away}`,
      penaltyFoulBy: 'Penalty, foul by ',
      penaltyFoulOn: ' on ',
      penaltyAgainst: 'Penalty given against ',
      after: {
        corner: 'after a corner',
        free_kick: 'after a free kick',
        throw_in: 'after a throw-in',
        goal_kick: 'after a goal kick',
        kick_off: 'after the kick-off',
        interception: 'after an interception',
        tackle: 'after a tackle',
        recovery: 'after a ball recovery',
        keeper: 'after a goalkeeper claim',
        penalty: null,
        other: null,
      },
      seconds: (n: number) => (n === 1 ? '1 second' : `${n} seconds`),
      passes: (n: number) => (n === 1 ? '1 pass' : `${n} passes`),
      gained: (metres: number) => `${metres} m gained`,
      xg: (xg: number) => `${xg.toFixed(2)} xG`,
      step: {
        opening: {
          corner: 'takes the corner',
          free_kick: 'takes the free kick',
          throw_in: 'takes the throw-in',
          goal_kick: 'takes the goal kick',
          kick_off: 'kicks off',
          interception: 'intercepts the ball',
          tackle: 'wins a tackle',
          recovery: 'recovers the ball',
          keeper: 'claims the ball',
          penalty: null,
          other: null,
        },
        wins: 'wins the ball',
        interceptsPassBy: 'intercepts a pass by ',
        /** How the opponent lost the ball: the words either side of his name, or without one. */
        lost: {
          pass: { before: ' after a pass by ', after: '', alone: ' after a loose pass' },
          corner: { before: ' after a corner by ', after: '', alone: ' after a corner' },
          miscontrol: { before: ' after ', after: ' miscontrols it', alone: ' after a miscontrol' },
          dispossessed: {
            before: ' after ',
            after: ' is dispossessed',
            alone: ' after a dispossession',
          },
          dribble: {
            before: ' after ',
            after: "'s dribble fails",
            alone: ' after a failed dribble',
          },
          shot: { before: ' after a shot by ', after: '', alone: ' after a shot' },
          other: { before: ' from ', after: '', alone: '' },
        },
        winsIt: 'wins it',
        touch: 'takes a touch',
        carries: (metres: number) => `carries it ${metres} m`,
        beatsMan: 'beats a man',
        triesMan: 'tries to beat a man',
        pass: { plain: 'passes it on', cross: 'crosses', through: 'plays a through ball' },
        passTo: { plain: 'passes to ', cross: 'crosses to ', through: 'plays a through ball to ' },
        missed: {
          plain: 'misplaces a pass',
          cross: 'misplaces a cross',
          through: 'misplaces a through ball',
        },
        shoots: 'shoots',
        scores: 'scores',
        takesPenalty: (result: string) => `takes the penalty and ${result}`,
        fromFreeKick: (result: string) => `${result} from the free kick`,
        /** Added after "shoots", by the shot's outcome; an outcome not listed adds nothing. */
        outcomes: {
          Saved: ', saved',
          'Saved Off Target': ', saved',
          'Saved to Post': ', saved onto the post',
          Blocked: ', blocked',
          'Off T': ', off target',
          Wayward: ', well off target',
          Post: ', off the post',
        } as Readonly<Record<string, string>>,
        ownGoalBy: 'Own goal by ',
        /** Between the actions of one step: the first words join all but the last. */
        then: ', ',
        and: ' and ',
        /** Added to a restart's opening when its first action is the pass itself. */
        finding: ', finding ',
        notReached: ', but it does not reach a teammate',
        /** Followed by the name of whoever gave away the penalty. */
        fouledBy: 'is fouled by ',
      },
      bestPass: (xt: string) => `Most valuable pass of the move: +${xt}`,
      xt: 'xT',
      previous: 'Previous',
      play: 'Play the move',
      pause: 'Pause',
      next: 'Next',
      controlsLabel: 'Move controls',
      position: (n: number | null, total: number) =>
        n === null
          ? total === 1
            ? 'Whole move, 1 step'
            : `Whole move, ${total} steps`
          : `Step ${n} of ${total}`,
      announce: (n: number, total: number, text: string) => `Step ${n} of ${total}: ${text}`,
      stepsLabel: 'Steps of the move',
      /** The button shows the player's initials, so its name has to hold them too. */
      showStep: (n: number, who: string) => `Show step ${n}, ${who}`,
      showEarlier: (n: number) => (n === 1 ? 'Show 1 earlier step' : `Show ${n} earlier steps`),
      hideEarlier: 'Hide earlier steps',
      summary: (label: string, team: string, clock: string, steps: number, end: string) =>
        `${label} by ${team} at ${clock}: ${steps === 1 ? '1 step' : `${steps} steps`}, ending in ${end}.`,
      endGoal: (name: string) => `a goal by ${name}`,
      endOwnGoal: (name: string) => `an own goal by ${name}`,
      endShot: (name: string) => `a shot by ${name}`,
      direction: (team: string) => `${team} attack`,
      directionUp: 'upwards.',
      directionRight: 'to the right.',
      legend: { pass: 'Pass', carry: 'Carry', shot: 'Shot' },
      positions: {
        teammate: 'Teammate',
        opponent: 'Opponent',
        keeper: 'Goalkeeper (square)',
        note: "Players' positions are known only at the shot.",
        /** Shown on earlier steps, so the positions are not missed. */
        later: 'The last step also shows where the players stood at the shot.',
        missing: 'Player positions were not recorded for this moment.',
        listLabel: 'Players at the shot',
        mark: (name: string, teammate: boolean, keeper: boolean) =>
          `${name}, ${teammate ? 'teammate' : 'opponent'}${keeper ? ', goalkeeper' : ''}`,
      },
    },
    preKickoff: {
      boardLabel: (home: string, away: string) => `Line-ups: ${home} and ${away}`,
      finalScore: 'Final score',
      finalScoreLabel: (home: string, hs: number, as: number, away: string) =>
        `Final score: ${home} ${hs}, ${away} ${as}`,
      noScore: 'No final score is recorded for this match.',
      play: 'Watch the full match',
      intro:
        'Both starting line-ups are on the board. Watch the full match and it unfolds event by event, with the score, expected goals and momentum building as it goes.',
      xiLabel: (team: string) => `${team} starting line-up`,
      formation: (formation: string) => `Formation ${formation}`,
      noLineup: 'No line-up is recorded for this team.',
      openProfile: (name: string) => `Open profile of ${name}`,
    },
    speedGroupLabel: 'Speed',
    backToLive: 'Back to the live edge',
    viewingEarlier: (clock: string) =>
      `Showing the match as it stood at ${clock}. The replay keeps running in the background.`,
    status: {
      connecting: 'Connecting',
      live: 'Live',
      paused: 'Paused',
      ended: 'Full time',
      reconnecting: 'Connection lost, reconnecting',
      error: 'The stream stopped and could not be resumed',
    },
    scoreboardLabel: (home: string, hs: number, as: number, away: string, clock: string) =>
      `${home} ${hs}, ${away} ${as}, ${clock}`,
    xgLine: (home: number, away: number) => `xG ${home.toFixed(2)} to ${away.toFixed(2)}`,
    xgUnavailable: 'xG is not available for this match.',
    waiting: 'Waiting for the first event.',
    live: {
      title: 'Live pitch',
      toggleLabel: 'Pitch view',
      showLive: 'Live pitch',
      showShots: 'Shots so far',
      waiting: 'The pitch fills in once the first event arrives.',
      label: (clock: string, type: string, player: string | null, team: string) =>
        `Live pitch. Latest event at ${clock}: ${type}${player ? `, ${player}` : ''}, ${team}.`,
      labelEmpty: 'Live pitch. No events yet.',
      legend: 'Dots are shots, sized by expected goals. A gold ring is a goal.',
    },
    shotsTitle: 'Shots so far',
    shotsCaveat: 'Both teams share one pitch: home attacks right, away attacks left.',
    xgTitle: 'Cumulative xG',
    momentumTitle: 'Momentum',
    momentumWaiting: 'Momentum appears once the first minutes are played.',
    momentumNote:
      'Expected threat (xT) added over the previous 5 minutes. Higher means more of the ball is going forward.',
    momentumGoalLegend: 'Goal',
    momentumGoalTitle: (p: { name: string | null; ownGoal: boolean; minute: number }) =>
      p.ownGoal
        ? `Own goal, ${p.minute}'`
        : p.name
          ? `Goal, ${p.name} ${p.minute}'`
          : `Goal, ${p.minute}'`,
    momentumGoalsHeader: 'Goals',
    momentumUnavailable: 'Momentum is not available: the xT grid was not applied to this match.',
    momentumLabel: (home: string, away: string, hv: number, av: number) =>
      `Momentum, rolling 5-minute xT: ${home} ${hv.toFixed(2)}, ${away} ${av.toFixed(2)} at the latest point`,
    feedTitle: 'Event feed',
    feedLabel: 'Recent events',
    feedLead: (p: { minute: number; second: number; type: string; team: string }) =>
      `${p.minute}:${String(p.second).padStart(2, '0')} ${p.team}: ${p.type}`,
    feedTail: (outcome: string | null) => (outcome ? ` (${outcome})` : ''),
    subTitle: 'Substitution impact',
    subIntro: 'Per 90 minutes, for the same length of play before and after each change.',
    subNone: 'No substitutions yet.',
    subColumns: {
      minute: 'Min',
      team: 'Team',
      change: 'Change',
      window: 'Window',
      xgFor: 'xG for',
      xgAgainst: 'xG against',
      xt: 'xT for',
    },
    subChange: (off: string, on: string) => `${off} off, ${on} on`,
    subWindow: (m: number) => `${Math.round(m)} min each side`,
    subFigure: (before: number | null, after: number | null) =>
      before === null || after === null ? 'n/a' : `${before.toFixed(2)} to ${after.toFixed(2)}`,
    subUnavailable: 'n/a',
    follow: {
      title: 'Followed players',
      intro:
        'Pick up to 5 players to follow. Their figures are counted from the events played so far, so they stay right when you pause, scrub or reach full time.',
      selectLabel: 'Follow a player',
      selectPlaceholder: 'Choose a player',
      limit: (n: number) => `You can follow up to ${n} players. Stop following one to add another.`,
      none: 'Nobody followed yet.',
      chipsLabel: 'Players you follow',
      remove: (name: string) => `Stop following ${name}`,
      openProfile: (name: string) => `Open profile of ${name}`,
      cardLabel: (name: string) => `Figures so far for ${name}`,
      notOnPitch: 'Has not played yet.',
      stats: {
        events: 'Events',
        touches: 'Touches',
        passes: 'Passes',
        shots: 'Shots',
        goals: 'Goals',
        xg: 'xG',
        xa: 'xA',
        xt: 'xT added',
        aerials: 'Aerials',
        counterpressures: 'Counterpressures',
        rating: 'Rating',
      },
      aerialsValue: (won: number, lost: number) => `${won}-${lost}`,
      passesValue: (done: number, tried: number) => `${done}/${tried}`,
      na: 'n/a',
      ratingNote:
        'Live rating counts goals, chances, ball progression and defending so far. Cards are added at full time.',
    },
    players: {
      title: 'Player stats',
      liveNote: (clock: string) =>
        `Figures up to ${clock}. At full time this switches to the final match figures.`,
      finalNote: 'Final match figures.',
      caption: 'Player stats for both teams',
      follow: (name: string) => `Follow ${name}`,
      following: (name: string) => `Stop following ${name}`,
      followHeader: 'Follow',
      followShort: 'Follow',
      followingShort: 'Following',
      followFull: (n: number) => `You already follow ${n} players`,
      ratingTitle: (name: string, rating: string) => `${name}, rating ${rating}`,
      ratingHow: 'How this rating was built',
      ratingNone: 'No rating: under 10 minutes played',
      cols: {
        player: 'Player',
        team: 'Team',
        minutes: 'Min',
        goals: 'Goals',
        assists: 'Assists',
        shots: 'Shots',
        xg: 'xG',
        xa: 'xA',
        passes: 'Passes',
        passPct: 'Pass %',
        touches: 'Touches',
        defensive: 'Tackles and interceptions',
        aerials: 'Aerials',
        counterpressures: 'Counterpressures',
        xt: 'xT',
        cards: 'Cards',
        rating: 'Rating',
      },
      aerialsValue: (won: number, lost: number) => `${won}-${lost}`,
      cards: (y: number, r: number) =>
        [y > 0 ? `${y} yellow` : '', r > 0 ? `${r} red` : ''].filter(Boolean).join(', ') || '–',
    },
    networkPlayers: 'Players in this network',
    networkPlayerLink: (name: string, touches: number) => `${name}, ${touches} touches`,
    networkTitle: 'Pass network',
    networkTeam: 'Team',
    networkNote: (min: number) =>
      `Players sit at their average position; a line joins two players once they have exchanged ${min} completed passes. The receiver is the next player on the ball.`,
    networkEmpty: 'No completed passes yet.',
    networkLabel: (players: number, links: number) =>
      `Pass network: ${players} ${players === 1 ? 'player' : 'players'}, ${links} ${links === 1 ? 'link' : 'links'}`,
    networkNodeTooltip: (name: string, passes: number) =>
      `${name}: ${passes} ${passes === 1 ? 'pass' : 'passes'} played or received, shown at the average position`,
    networkEdgeRow: (a: string, b: string, n: number) => `${a} and ${b}: ${n} completed passes`,
    networkLegend: 'Line thickness shows how many passes two players exchanged.',
    streamError: 'The live stream is unavailable. Try again, or pick another match.',
  },
  ui: {
    theme: {
      label: 'Theme',
      system: 'System',
      light: 'Light',
      dark: 'Dark',
    },
    cardMenu: {
      label: (title: string) => `Options for ${title}`,
      computedTitle: 'Computed',
      computedBody: 'ScoutLens computed this text from the card figures. No model wrote it.',
      aiBody: 'A model wrote this text around figures ScoutLens computed.',
    },
    termHint: (term: string) => `What is ${term}?`,
    sortBy: (label: string) => `Sort by ${label}`,
    percentileLegend: {
      note: 'Each bar is a percentile among players in the same position. The number is always shown. A thin line with end caps is the 80% range the data supports: the wider it is, the less the figure says.',
      teamNote: (of: number) =>
        `Bar = league rank. A full bar is 1st of ${of}, an empty bar is last.`,
    },
    pageLoading: 'Loading page',
    loadingPage: {
      player: 'Loading player profile',
      similar: 'Loading similar players',
      report: 'Loading scouting report',
      league: 'Loading league table',
      team: 'Loading team',
      matches: 'Loading matches',
      replay: 'Loading match replay',
    },
    retry: 'Try again',
    errorState: { title: 'This did not load. Try again.' },
    route: {
      errorTitle: 'This page did not load',
      errorBody: 'Try again in a moment.',
      notFoundTitle: 'Page not found',
      notFoundBody:
        'There is nothing at this address. The link may be old, or the id may be wrong.',
      playerNotFoundTitle: 'Player not found',
      teamNotFoundTitle: 'Team not found',
      backHome: 'Back to player search',
      backTeams: 'Back to teams',
    },
  },
} as const;
