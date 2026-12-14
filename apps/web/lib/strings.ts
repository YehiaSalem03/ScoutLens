/**
 * Every user-facing string lives here (PLAN section 8): one place to proofread, and the seam an
 * i18n layer would replace. Functions take the values they interpolate so call sites cannot
 * build a sentence by concatenation.
 */
import { ordinal } from '@scoutlens/shared';

/** Shown to the owner running the app locally; the public demo keeps the neutral reason. */
const DEV_AI_HINT =
  process.env.NODE_ENV === 'development'
    ? ' To switch it on, add GROQ_API_KEY to apps/api/.env and restart the API.'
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
    shortcutsButton: 'Keyboard shortcuts',
    askButton: 'Ask Scout Desk',
    themeInMenu: 'Colour theme',
  },
  search: {
    title: 'Search ScoutLens',
    label: 'Search players, teams, matches and pages',
    placeholder: 'Search players, teams and matches',
    hint: 'Type at least 2 letters to find players. Enter opens the highlighted result.',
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
  toast: {
    undo: 'Undo',
    undone: 'Undone',
    linkCopied: 'Link copied',
    copyFailed: 'The link could not be copied. Copy it from the address bar.',
    compareLimit: 'You can compare up to 3 players',
    actionFailed: 'That did not work. Try again.',
  },
  og: {
    alt: 'ScoutLens: a red and a blue magnet on a pitch, with the line-up of a football recruitment board',
  },
  footer: {
    logoAlt: 'StatsBomb',
    logoCaption: 'StatsBomb',
    attribution: 'Data provided by StatsBomb',
    attributionUrl: 'https://github.com/statsbomb/open-data',
    modelNote: 'xG and xT are ScoutLens models, not StatsBomb figures.',
  },
  home: {
    title: 'Find your next signing',
    kicker: 'Summer 2016 transfer window',
    kickerDefault: 'Player search',
    takeaway: 'Filter by position, age and minutes, then compare the best fits and shortlist them.',
    /** The h1 when the league table is not available, so the page still opens on a sentence. */
    fallbackTitle: 'Open football data, read like a scout',
    fallbackBody: 'Search players, compare them, and see which teams beat their chances.',
    stats: { players: 'Players', teams: 'Teams', matches: 'Matches' },
    story: {
      headline: (team: string, pts: number) =>
        `${team} beat their chances by ${pts.toFixed(1)} points`,
      detail: (pts: number, xpts: number) =>
        `They won ${pts} points from chances worth ${xpts.toFixed(1)} expected points (xPts).`,
      won: 'Points won',
      worth: 'Chances were worth',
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
      compare: {
        title: 'Compare the top three',
        body: (names: string) => `${names}, side by side.`,
        cta: 'Open the comparison',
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
        failed: 'The analyst could not be reached. Your question was not answered; try again.',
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
    ageRange: 'Age range',
    filtersLabel: 'Filters',
    selectColumn: 'Select',
    selectRow: (name: string) => `Select ${name}`,
    selectedCount: (n: number) => `${n} selected`,
    compareSelected: 'Compare selected',
    compareNeed: 'Select 2 or 3 players to compare',
    compareMax: 'Compare takes at most 3 players',
    addSelected: 'Add to shortlist',
    clearSelection: 'Clear selection',
    addedMany: (n: number) => `${n} ${n === 1 ? 'player' : 'players'} added to your shortlist.`,
    alreadyListed: 'Those players are already on your shortlist.',
    searchLabel: 'Search players',
    searchPlaceholder: 'Name or nickname',
    position: 'Position',
    anyPosition: 'Any position',
    ageMin: 'Min age',
    ageMax: 'Max age',
    minMinutes: 'Minimum minutes played',
    minMinutesReason: (n: number) =>
      `Players under ${n} minutes are hidden: their per-90 figures swing too much to compare.`,
    sortLead: 'Lead metric for the position',
    sortBy: 'Sort by',
    competition: 'Competition',
    resultCount: (total: number) => `${total} ${total === 1 ? 'player' : 'players'}`,
    ageUnknownExcluded: (n: number) => `Unknown age excluded: ${n}`,
    errorTitle: 'Could not load players',
    errorBody: 'The search did not go through. Try again.',
    retry: 'Retry',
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
    unknownAge: '–',
    unknownPosition: '–',
    noPercentile: 'n/a',
    sortAscending: 'ascending',
    sortDescending: 'descending',
  },
  ai: {
    badgeAi: 'AI',
    badgeEvidenced: 'AI · evidenced',
    badgeComputed: 'Computed',
    badgeAiHint:
      'Written by a model around figures computed by ScoutLens. Hover a highlighted figure to see where it came from.',
    badgeComputedHint: 'Computed by ScoutLens from the card figures; no model wrote this.',
    askWhy: 'Ask why',
    askWhyBusy: 'Working out why',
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
    openFromMenu: 'Ask Scout Desk',
    close: 'Close',
    title: 'Scout Desk',
    subtitle: 'Ask about players, teams and squad swaps. Answers use only the loaded data.',
    inputLabel: 'Your question',
    placeholder: 'Who are the best young strikers?',
    send: 'Send',
    sending: 'Looking it up',
    clear: 'New chat',
    you: 'You',
    analyst: 'Scout Desk',
    failed: 'The analyst could not be reached. Your question was not answered; try again.',
    maxLength: 'Questions are limited to 500 characters.',
    personaLabel: 'Ask as',
    personas: {
      scouting: 'Scouting',
      opposition: 'Opposition',
      match: 'Match',
      season: 'Season',
    },
    /** Three starter questions per persona, shown before the first question. */
    starters: {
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
    },
    /** Starters for a player or team page, so "this player" resolves to the page being viewed. */
    pageStarters: {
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
    },
    dockLabel: 'Scout Desk panel',
    followUpLabel: 'Ask next',
    toolsUsed: (n: number) => (n === 1 ? 'Looked up 1 thing' : `Looked up ${n} things`),
    toolOk: 'done',
    toolFailed: 'failed',
    caveatLabel: 'Limits on this answer',
    unavailable: (reason: string) => `AI is off: ${reason}${DEV_AI_HINT}`,
  },
  card: {
    errorTitle: 'This card failed to render',
    errorBody: 'The rest of the page is unaffected.',
    retry: 'Retry',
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
    shotTooltip: (p: { minute: number; xg: number | null; outcome: string; extra: string }) =>
      `${p.minute}' ${p.outcome}${p.extra}, ${p.xg === null ? 'xG n/a' : `${p.xg.toFixed(2)} xG`}`,
    passTooltip: (p: {
      minute: number;
      outcome: string;
      progressive: boolean;
      xt: number | null;
    }) =>
      `${p.minute}' pass, ${p.outcome.toLowerCase()}${p.progressive ? ', progressive' : ''}${p.xt === null ? '' : `, xT ${p.xt >= 0 ? '+' : ''}${p.xt.toFixed(3)}`}`,
    defensiveTooltip: (p: { minute: number; kind: string; outcome: string | null }) =>
      `${p.minute}' ${p.kind}${p.outcome ? `, ${p.outcome.toLowerCase()}` : ''}`,
    binTooltip: (touches: number) => `${touches} ${touches === 1 ? 'touch' : 'touches'}`,
    radarTooltip: (series: string, axis: string, value: number | null) =>
      `${series}: ${axis}, ${value === null ? 'not available' : `${ordinal(Math.round(value))} percentile`}`,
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
    noMarks: 'Nothing to draw.',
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
    percentile: (n: number) => `${ordinal(Math.round(n))} percentile`,
    cardTitles: {
      radar: 'Season radar',
      form_trend: 'Form trend',
      key_metrics_table: 'Key metrics',
      game_state: 'Game state',
      similar_preview: 'Similar players',
      shot_map: 'Shot map',
      heatmap: 'Touch heatmap',
      pass_map: 'Pass map',
      defensive_map: 'Defensive actions',
    } as Record<string, string>,
    cardFailedTitle: 'This card could not be built',
    cardFailedBody: 'The rest of the profile is unaffected.',
    cardMissing: 'The server did not return this card.',
    cardRetry: 'Retry',
    pitchTabsLabel: 'Pitch views',
    pitchTabs: { shots: 'Shots', touches: 'Touches', passes: 'Passes', defensive: 'Defensive' },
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
    notAvailable: 'n/a',
    similarLink: 'Similar players',
    compareLink: 'Compare',
    tabsLabel: 'Player sections',
    tabs: { overview: 'Overview', pitch: 'Pitch maps', similar: 'Similar', report: 'Report' },
    heroFallback: { minutes: 'Minutes played', appearances: 'Appearances', age: 'Age' },
    heroStatsLabel: 'Headline figures',
    kicker: (team: string | null, position: string) =>
      [team, position].filter((p) => p && p !== '–').join(' · '),
    similarAll: 'See all similar players',
    similarIntro: 'The five closest players by playing style, within the same position group.',
    reportTitle: 'Print-ready scouting report',
    reportBody:
      'A one-page summary of this player: highlights, key metrics and the data attribution. Opens in a print view.',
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
      noShots: 'No shots to draw for this season.',
    },
    ask: {
      title: 'Ask about this player',
      intro: 'Answers use only the loaded data, and every figure is checked.',
      startersLabel: 'Starter questions',
      pending: 'Looking it up',
      failed: 'The analyst could not be reached. Your question was not answered; try again.',
      openDesk: 'Continue in Scout Desk',
      answerLabel: 'Answer',
    },
    similarBench: {
      shares: (labels: string[]) =>
        labels.length === 0 ? '' : `Shares ${labels.slice(0, 2).join(' and ')}`,
      open: (name: string, score: string) => `${name}, ${score}`,
    },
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
    retry: 'Retry',
    cardTitles: {
      radar_overlay: 'Radar comparison',
      metric_table: 'Metric comparison',
      shot_maps: 'Shot maps',
    } as Record<string, string>,
    metric: 'Metric',
    leader: 'Best of these players on this metric',
    leaderMark: 'best',
    percentileShort: (p: number) => `${ordinal(Math.round(p))} pct`,
    kicker: 'Head to head',
    takeawayPrompt: 'Pick two or three players to see who leads on each metric.',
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
    playerColour: (name: string) => `${name} (bar colour matches the radar)`,
    tableNote:
      "Figures are per 90 (rates in %). Percentile is within the player's own position group.",
    shotsSummary: (name: string, shots: number, goals: number, xg: number | null) =>
      `${name}: ${shots} shots, ${goals} goals${xg === null ? '' : `, ${xg.toFixed(2)} xG`}`,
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
    retry: 'Retry',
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
    thisPlayer: 'this player',
    meta: (team: string | null, age: number | null, minutes: number) =>
      [team, age === null ? 'age unknown' : `age ${Math.floor(age)}`, `${Math.round(minutes)} min`]
        .filter(Boolean)
        .join(' · '),
    compareWith: (name: string) => `Compare with ${name}`,
    roleUnassigned: 'No role',
    roleUnassignedHint: 'Roles are only assigned to players with enough minutes for a profile.',
    roleTitle: (group: string, label: string) => `${label} (${group})`,
    explorerTitle: 'Roles in this position group',
    explorerThis: 'This player',
    explorerSize: (n: number) => `${n} ${n === 1 ? 'player' : 'players'}`,
    explorerTop: 'Defining metrics',
    explorerExemplars: 'Closest to the role',
    explorerUnavailable: 'Roles are not available for this view.',
    explorerError: 'Roles could not be loaded.',
    loading: 'Loading similar players',
    explorerLoading: 'Loading roles',
    explorerLane: (label: string) => `Role: ${label}`,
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
      caption: (formation: string) =>
        `Most-used player in each position, drawn as a ${formation}. The shape is a display convention, not read from the data.`,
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
      actions: 'Recommended actions',
    } as Record<string, string>,
    cardFailedTitle: 'This card could not be built',
    cardFailedBody: 'The other cards are unaffected.',
    cardMissing: 'The server did not return this card.',
    cardRetry: 'Retry',
    headline: {
      unit: 'pts',
      leftOnTable: (v: number) => `${v.toFixed(1)} points below expectation`,
      ahead: (v: number) => `${v.toFixed(1)} points above expectation`,
      inLine: 'Points in line with expectation',
      season: (matches: number) =>
        `Season to date, all ${matches} ${matches === 1 ? 'match' : 'matches'}`,
      detail: (pts: number, xpts: number, matches: number) =>
        `${pts} points from chances worth ${xpts.toFixed(1)} xPts over ${matches} ${matches === 1 ? 'match' : 'matches'}`,
      rank: (rank: number | null, of: number) =>
        rank === null ? '' : `Table position by xPts: ${ordinal(rank)} of ${of}`,
    },
    /** Rank 1 is the best end for every metric except directness (the API's season-cards rule); the words say what that end means. */
    polarity: {
      ppda: {
        note: 'low PPDA = more pressing',
        top: 'presses most intensely',
        bottom: 'presses least',
      },
      xg_against: {
        note: 'low xG against = fewer chances conceded',
        top: 'concedes the fewest chances',
        bottom: 'concedes the most chances',
      },
      directness: { note: 'neither end is better: it describes style', top: null, bottom: null },
    } as Record<string, { note: string; top: string | null; bottom: string | null }>,
    hero: {
      top: 'top of the league',
      bottom: 'bottom of the league',
      middle: 'mid-table',
      rank: (rank: number, of: number) => `${ordinal(rank)} of ${of}`,
    },
    waterfall: {
      label: (title: string, total: number) =>
        `${title}: ${total >= 0 ? '+' : '-'}${Math.abs(total).toFixed(1)} goals in total`,
      tableNote: 'Each bar adds to the one before; the last bar is the actual goal difference.',
      colStep: 'Step',
      colChange: 'Change (goals)',
      colRunning: 'Running total',
      point: (label: string, value: number, end: number, total: boolean) =>
        total
          ? `${label}: ${value >= 0 ? '+' : '-'}${Math.abs(value).toFixed(1)} goals`
          : `${label}: ${value >= 0 ? '+' : '-'}${Math.abs(value).toFixed(1)} goals, running total ${end >= 0 ? '+' : '-'}${Math.abs(end).toFixed(1)}`,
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
        `${window ? `${window[0]?.toUpperCase()}${window.slice(1)}: ` : ''}${ptsVsExp >= 0 ? '+' : '-'}${Math.abs(ptsVsExp).toFixed(1)} pts vs expected (positive = over-performance)`,
    },
    weak: {
      status: { weak: 'Weak', typical: 'Typical', strong: 'Strong' },
      outlier: 'Stands out from the squad',
      percentile: (p: number) => `${ordinal(Math.round(p))} percentile`,
      minutes: (m: number) => `${Math.round(m)} min`,
      find: (label: string) => `Find ${label.toLowerCase()} players`,
      findAria: (label: string) => `Search for ${label} players, pre-filtered to this position`,
      targetsTitle: 'Suggested targets',
      targetsNote:
        'From other teams in this competition, ranked by the same key-metric percentiles as the group.',
      targetMeta: (percentile: number, minutes: number) =>
        `${ordinal(Math.round(percentile))} percentile · ${Math.round(minutes)} min`,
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
    heroNoData: 'The season figures could not be loaded; the cards below may still work.',
    investigate: {
      title: 'Investigate',
      body: 'Ask where the season changed and watch the analyst query the match data step by step. It scans the match-by-match series, checks the stretch it flags, then answers; every figure in the answer comes from those results.',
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
      suggestions: [
        'Where did the season change?',
        'Did the results follow the chances?',
        'Is the home and away form different?',
      ],
    },
    comingLabel: 'Not available yet',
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
    teamUnknownTitle: 'That team has no lineup',
    teamUnknownBody: 'The team or competition-season in the link is not in this database.',
    formationLabel: (formation: string) => `Formation ${formation}`,
    slotEmpty: 'No player',
    slotAssigned: (name: string) => `In: ${name}`,
    /** Starts with the visible text (code, name, incoming) so the accessible name contains it (WCAG 2.5.3). */
    slotLabel: (visible: string, label: string) => `${visible}, ${label} slot`,
    selectedSlot: 'Selected slot',
    trayTitle: 'Shortlist',
    trayEmptyTitle: 'Your shortlist is empty',
    trayEmptyBody: 'Add players to your shortlist first, then bring them here.',
    traySearchLabel: 'Search a player to shortlist',
    traySearchPlaceholder: 'Search a player',
    traySearchAction: 'Search',
    trayEmptyAction: 'Find players',
    assignLabel: (name: string) => `Assign ${name} to slot`,
    assignPlaceholder: 'Assign to slot',
    unassign: 'Remove from slot',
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
    loading: 'Working out the estimate...',
    errorTitle: 'The estimate could not be made',
    lineupErrorTitle: 'The lineup could not be loaded',
    errorBody: 'This did not load. Try again.',
    retry: 'Retry',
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
    empty: 'Your shortlist is empty.',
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
    removeLabel: 'Remove',
    notes: 'Notes',
    notesPlaceholder: 'Why this player?',
    tags: 'Tags',
    tagPlaceholder: 'Add a tag, press Enter',
    removeTag: (tag: string) => `Remove tag ${tag}`,
    viewProfile: 'Profile',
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
    summary: 'Summary',
    radar: 'Percentile radar',
    shots: 'Shot map',
    similar: 'Most similar players',
    similarNone: 'No similar players are listed.',
    similarRow: (score: number) => `Similarity ${score.toFixed(2)}`,
    cardFailed: (id: string) => `The ${id.replace('_', ' ')} card could not be built.`,
    dataWindow: 'Data window',
    window: (comp: string, ingested: number | null, claimed: number | null) =>
      ingested === null ? comp : `${comp}: ${ingested} of ${claimed ?? ingested} matches loaded`,
    builtAt: (v: string, d: string) => `Data version ${v}, built ${d}`,
    generated: (d: string) => `Generated ${d}`,
    print: 'Print or save as PDF',
    loadError: 'The report could not be built.',
    modelNote:
      'Percentiles compare players in the same position group in this competition-season. Expected goals are from ScoutLens’ own model.',
  },
  matches: {
    title: 'Match replay',
    intro:
      'Pick a match and replay it event by event, with the score, expected goals and momentum building as it goes.',
    caption: 'Matches, newest first',
    columns: { date: 'Date', match: 'Match', score: 'Score', replay: 'Replay' },
    replayLink: (label: string) => `Replay ${label}`,
    empty: 'No matches are loaded for this competition-season.',
    loadError: 'The match list could not be loaded.',
    notFound: 'This match does not exist.',
    disabledTitle: 'Replay is switched off',
    disabledBody:
      'This deployment has the replay stream turned off, so the match cannot be played back.',
    teamFilter: 'Team',
    allTeams: 'All teams',
    weekOf: (date: string) => `Week of ${date}`,
    count: (shown: number) => `${shown} ${shown === 1 ? 'match' : 'matches'}`,
    groupCaption: (week: string) => `Matches, ${week}`,
    filterEmpty: 'This team has no matches in the competition-season.',
  },
  replay: {
    title: (home: string, away: string) => `${home} v ${away}`,
    subtitle: (date: string, stage: string | null) => (stage ? `${date}, ${stage}` : date),
    controlsLabel: 'Replay controls',
    play: 'Play',
    pause: 'Pause',
    restart: 'Replay from the start',
    retry: 'Try again',
    speedLabel: 'Speed',
    speedOption: (n: number) => `${n}×`,
    scrubLabel: 'Scrub through the events received so far',
    scrubValue: (clock: string) => `at ${clock}`,
    backToLive: 'Back to the live edge',
    viewingEarlier: (clock: string) =>
      `Showing the match as it stood at ${clock}. The replay keeps running in the background.`,
    focusLabel: 'Focus player',
    focusNone: 'No focus player',
    focusHome: 'Home',
    focusAway: 'Away',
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
    shotsTitle: 'Shots so far',
    shotsCaveat: 'Both teams share one pitch: home attacks right, away attacks left.',
    xgTitle: 'Cumulative xG',
    momentumTitle: 'Momentum',
    momentumWaiting: 'Momentum appears once the first minutes are played.',
    momentumNote:
      'Expected threat (xT) added over the previous 5 minutes. Higher means more of the ball is going forward.',
    momentumUnavailable: 'Momentum is not available: the xT grid was not applied to this match.',
    momentumLabel: (home: string, away: string, hv: number, av: number) =>
      `Momentum, rolling 5-minute xT: ${home} ${hv.toFixed(2)}, ${away} ${av.toFixed(2)} at the latest point`,
    feedTitle: 'Event feed',
    feedLabel: 'Recent events',
    feedItem: (p: {
      minute: number;
      second: number;
      type: string;
      outcome: string | null;
      player: string | null;
      team: string;
    }) =>
      `${p.minute}:${String(p.second).padStart(2, '0')} ${p.team}: ${p.type}${p.player ? `, ${p.player}` : ''}${p.outcome ? ` (${p.outcome})` : ''}`,
    involved: 'involved',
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
    focusTitle: 'Followed player',
    focusIdle: 'Choose a player to follow their running totals.',
    focusTotals: { events: 'Events', shots: 'Shots', goals: 'Goals', xg: 'xG', xt: 'xT added' },
    focusNa: 'n/a',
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
      aiTitle: 'Written by AI',
      aiBody: 'A model wrote this text around figures ScoutLens computed.',
    },
    termHint: (term: string) => `What is ${term}?`,
    sortBy: (label: string) => `Sort by ${label}`,
    percentileLegend: {
      note: 'Each bar is a percentile among players in the same position. The number is always shown.',
    },
    pageLoading: 'Loading page',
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
