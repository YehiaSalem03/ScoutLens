/**
 * Every user-facing string lives here (PLAN section 8): one place to proofread, and the seam an
 * i18n layer would replace. Functions take the values they interpolate so call sites cannot
 * build a sentence by concatenation.
 */
export const strings = {
  appName: 'ScoutLens',
  tagline: 'Football recruitment analytics',
  nav: { home: 'Players', teams: 'Teams', compare: 'Compare', shortlist: 'Shortlist' },
  shell: {
    skipToContent: 'Skip to content',
    compSwitcherLabel: 'Competition and season',
    allCompetitions: 'All competitions',
    metaUnavailable: 'The data service is not responding. Figures below may be missing.',
    dataVersion: (v: string) => `Data ${v}`,
  },
  footer: {
    attributionLead: 'Football data provided by',
    logoAlt: 'StatsBomb',
    logoCaption: 'StatsBomb',
    modelNote: 'xG and xT are ScoutLens models, not StatsBomb figures.',
  },
  home: {
    title: 'Find a player',
    searchLabel: 'Search players',
    searchPlaceholder: 'Name or nickname',
    position: 'Position',
    anyPosition: 'Any position',
    ageMin: 'Min age',
    ageMax: 'Max age',
    minMinutes: 'Min minutes',
    sortBy: 'Sort by',
    competition: 'Competition',
    resultCount: (total: number) => `${total} ${total === 1 ? 'player' : 'players'}`,
    ageUnknownExcluded: (n: number) => `Unknown age excluded: ${n}`,
    loading: 'Loading players',
    errorTitle: 'Could not load players',
    errorBody: 'The search request failed. Check that the API is running, then retry.',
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
      minutes: 'Min',
      matches: 'Apps',
      keyMetrics: 'Key metrics (percentile in position)',
    },
    unknownAge: '–',
    noPercentile: 'n/a',
    sortAscending: 'ascending',
    sortDescending: 'descending',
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
  positions: {
    GK: 'Goalkeeper',
    CB: 'Centre-back',
    FB: 'Full-back',
    DM_CM: 'Midfielder',
    AM_W: 'Attacking mid / winger',
    ST: 'Striker',
  },
} as const;
