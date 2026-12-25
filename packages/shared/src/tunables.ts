/**
 * Every threshold the analytics and AI layers use, in one place.
 *
 * Design position: a bare number in an analytics file cannot be audited, and a
 * number whose origin nobody remembers gets "tuned" until the tests pass.
 * Each entry therefore carries `provenance`: where the value came from (a
 * spec, a measurement, or an honest "design choice, revisit when X"). A test
 * (`tunables.test.ts`) fails on an empty provenance, so adding an unexplained
 * threshold breaks CI rather than review.
 */

export interface Tunable<T> {
  readonly value: T;
  /** Where the value came from and when to revisit it. Never empty. */
  readonly provenance: string;
}

function tunable<T>(value: T, provenance: string): Tunable<T> {
  return { value, provenance };
}

export const TUNABLES = {
  grounding: {
    /**
     * Small integers a sentence may use without citing a source. Withholding
     * them rejects ordinary English ("two of the five") as if it were an
     * invented statistic. Same set as the reference grounding check.
     */
    alwaysAllowedIntegers: tunable(
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 100] as readonly number[],
      'Ported behaviour from the skill grounding check (core/grounding.py ALWAYS_ALLOWED); revisit if evals show valid prose rejected.',
    ),
    /**
     * Absorbs binary float error so a figure written at its own precision is
     * not rejected by a difference in the fifteenth decimal place.
     */
    roundingEpsilon: tunable(
      1e-9,
      'Numerical guard far below one unit in the last written place (1e-1 at the coarsest); not a data threshold.',
    ),
    /** Divisors for k / m / bn forms of a figure; a card holding 8770000 may be quoted "8.77m". */
    scaleDivisors: tunable(
      [1_000, 1_000_000, 1_000_000_000] as readonly number[],
      'SI-style magnitude words used in prose; matches the skill grounding check.',
    ),
    /** Decimal places prose is written to when pre-rendering the string path. */
    prosePlaces: tunable(
      [0, 1, 2] as readonly number[],
      'Two places covers percentages and per-90 figures; the numeric rounding check covers finer precision.',
    ),
  },
  narration: {
    /** Upper bound on a narration, in characters, before the validator rejects it (PLAN §10 rule 8). */
    maxChars: tunable(
      320,
      'Design choice (PLAN §10 rule 8): fits a card footer without scrolling; revisit with Phase 6d eval lengths.',
    ),
    /** Upper bound on sentences in a narration (PLAN §10 rule 8). */
    maxSentences: tunable(
      3,
      'Design choice (PLAN §10 rule 8): one claim, one qualifier, one caveat; revisit with Phase 6d evals.',
    ),
    /** Percentile floors for the evaluative bands; below `belowAverage` is poor. */
    bandCuts: tunable(
      { excellent: 90, good: 70, average: 30, belowAverage: 10 },
      'Design choice (roadmap Q1): top decile, next fifth, the broad middle, then the bottom two bands; revisit when eval prose reads too generous or too harsh.',
    ),
    /** Most figures listed under "Sources considered" on a narrated card. */
    maxConsidered: tunable(
      12,
      'Design choice (roadmap Q3): a short list a reader will open; the prompt already caps facts at narrationMaxFacts, so this trims the display, not the evidence.',
    ),
    /** A change smaller than this share of its earlier value reads as stable. */
    stableShare: tunable(
      0.05,
      'Design choice (roadmap Q1): within five percent of the earlier figure is noise at per-90 sample sizes; revisit against the reliability table.',
    ),
  },
  windows: {
    /** Matches in the `last_5` window preset. */
    last5Matches: tunable(5, 'Short-form window used by the form trend (PLAN §4 periods row).'),
    /** Matches in the `last_10` window preset. */
    last10Matches: tunable(10, 'Medium-form window used by the form trend (PLAN §4 periods row).'),
  },
  /**
   * Step detection over a labelled series (core/anomalies.py behaviour, PLAN §4 anomalies row).
   * Constants are the reference module's; the form trend overrides the floor (see player.formStepMinAbs).
   */
  anomalies: {
    /** Share of the series' typical magnitude below which a step is noise. */
    scaleFraction: tunable(
      0.05,
      'Ported from the skill anomalies module (SCALE_FRACTION); revisit with real form series.',
    ),
    /** A step must be this many times the median step to be flagged. */
    relativeFactor: tunable(2, 'Ported from the skill anomalies module (RELATIVE_FACTOR).'),
    /** Smallest step ever flagged when the series has no scale (all zero). */
    defaultFloor: tunable(
      1,
      'Ported from the skill anomalies module (DEFAULT_FLOOR); suits counts, so per-90 series pass their own minAbs.',
    ),
    /** Multiples of sqrt(typical) a count step needs to clear Poisson-style noise. */
    countNoiseFactor: tunable(
      2,
      'Ported from the skill anomalies module (COUNT_NOISE_FACTOR): two standard deviations of a count.',
    ),
    /** Share (percent) of the total at which one category is called dominant. */
    dominanceSharePct: tunable(55, 'Ported from the skill anomalies module (DOMINANCE_SHARE_PCT).'),
    /** Largest-to-second ratio at which one category is called dominant. */
    dominanceRatio: tunable(2, 'Ported from the skill anomalies module (DOMINANCE_RATIO).'),
    /** Share (percent) of a swing the named causes must explain before the evidence needs no coverage caveat. */
    evidenceCoveragePct: tunable(
      50,
      'PLAN §4 evidence row: a coverage caveat when named contributors cover < 50%.',
    ),
  },
  /** Player profile (PLAN §7 player endpoints, §9 form trend). */
  player: {
    /** Matches in the rolling form window. */
    formRollingMatches: tunable(5, 'PLAN §9 form-trend row: rolling 5-match xG + xA per 90.'),
    /** Minutes a rolling or comparison window needs before its per-90 figure is shown. */
    formMinWindowMinutes: tunable(
      180,
      'Design choice (3c): two full matches; a per-90 over less is one chance away from doubling. Revisit on pl1516 form series.',
    ),
    /** Smallest rolling-form step (xG + xA per 90) worth flagging; the reference floor of 1 would never fire on per-90 xG. */
    formStepMinAbs: tunable(
      0.15,
      'Design choice (3c): about a quarter of a typical forward xG + xA per 90 (0.6); revisit against the pl1516 step distribution.',
    ),
    /** Percentile at or above which a metric is highlighted as a strength. */
    highlightStrengthPercentile: tunable(
      75,
      'Design choice (3c): top quartile of the position group.',
    ),
    /** Percentile at or below which a metric is highlighted as a weakness. */
    highlightWeaknessPercentile: tunable(
      25,
      'Design choice (3c): bottom quartile of the position group.',
    ),
    /** Most strengths and most weaknesses shown in the highlights card. */
    highlightCount: tunable(3, 'Design choice (3c): three fit a card without scrolling.'),
    /** Fewest goals above xG for the report to warn that they may not keep coming. */
    goalsWarningGap: tunable(
      1,
      'Design choice: under one whole goal, the gap is too small to tell a reader about.',
    ),
    /** Most axes on the season radar. */
    radarMaxAxes: tunable(
      8,
      'Design choice (3c): more than eight spokes stop being readable (PLAN §8 radar).',
    ),
    /** Fewest axes with a percentile for a radar to be drawn. */
    radarMinAxes: tunable(3, 'A polygon needs three vertices.'),
    /** Rows a pitch card returns; beyond it the selection rule applies and truncation is stated. */
    pitchMaxRows: tunable(
      300,
      'Design choice (3c): a season of shots is under 150; passes are the only kind that exceeds it, and 300 marks keeps the SVG responsive.',
    ),
    /** Most actions the top-actions list and the top_actions tool return, whatever the caller asks. */
    topActions: tunable(
      8,
      'Design choice (round 6): a short list a reader scans in one look; a hard cap also keeps the per-action values of the licensed data from being enumerated through the API.',
    ),
  },
  /** Player similarity and the compare screen (PLAN §9 similarity row, §7 /compare). */
  similarity: {
    /**
     * Weight on a dimension that is a key metric of the position group (keyMetricIds); other
     * dimensions weigh 1. The "role weights per position in config" of PLAN §9: a striker is
     * more like another striker for shots and box presence than for fouls won.
     */
    keyMetricWeight: tunable(
      1.5,
      'Design choice (4a): key metrics count half again as much as the rest; revisit once the Similar screen shows which neighbours look wrong.',
    ),
    /** Smallest z (both players) for a metric to count as a shared strength. */
    sharedMinZ: tunable(0.5, 'PLAN §9 similarity row: top dims by min(z_a, z_b) > 0.5.'),
    /** Shared strengths named per neighbour. */
    sharedCount: tunable(3, 'PLAN §9 similarity row: top 3 dims by min(z_a, z_b).'),
    /** Neighbours returned by default and at most (the endpoint limit). */
    defaultLimit: tunable(5, 'Design choice (4a): five rows fit the Profile preview card.'),
    maxLimit: tunable(10, 'PLAN §7: /players/:id/similar limit <= 10.'),
    /** Decimal places a cosine score is rounded to in responses. */
    scorePlaces: tunable(
      3,
      'Three places separate neighbours without implying precision the 14-18 dimension vectors do not have.',
    ),
  },
  compare: {
    /** Percentile points a player must lead the runner-up by to "win" a family in the verdict. */
    verdictMarginPercentile: tunable(
      10,
      'Design choice (round 3): a lead under ten percentile points is too small to call, so no winner is named; revisit after reading real comparisons.',
    ),
    minPlayers: tunable(2, 'PLAN §7: /compare ids (2-3).'),
    maxPlayers: tunable(
      3,
      'PLAN §7: /compare ids (2-3); three overlaid polygons are the readable limit.',
    ),
    /** Shots per player drawn on the compare shot maps. */
    shotMapMaxRowsPerPlayer: tunable(
      150,
      'Design choice (4a): three players x 150 shots keeps the compare pitch under 450 marks; the highest-xG shots are kept.',
    ),
  },
  /**
   * Player-metric eligibility. Read by the pipeline's player transforms, so it must stay
   * import-free (Node loads this file directly, see transforms/player/config.ts).
   */
  metrics: {
    /** Minutes a league player needs before a per-90 figure or percentile is published. */
    minMinutesLeague: tunable(
      900,
      'PLAN §9 per-90 row (league 900 = ten full matches); revisit if the pl1516 pool looks thin at the cut.',
    ),
    /** Minutes a tournament player needs; tournaments are 3-7 matches, so the bar is lower. */
    minMinutesTournament: tunable(
      270,
      'PLAN §9 per-90 row (tournament 270 = three full matches, a group stage).',
    ),
    /** Smallest position-group pool a percentile is published for; below it the rank is noise. */
    minPoolSize: tunable(
      20,
      'PLAN §9 percentile row (NULL if pool < 20); a rank among fewer than 20 players moves by 5 points per place.',
    ),
    /**
     * Attempts a rate metric needs before it ranks, keyed by metric id. A 100% pass rate
     * from 3 passes must not top the table.
     */
    minRateAttempts: tunable(
      {
        pass_completion_pct: 200,
        pass_completion_under_pressure_pct: 40,
        dribble_success_pct: 20,
        tackle_win_pct: 20,
        aerial_win_pct: 20,
        // The denominator is minutes on the pitch; the minutes bar already gates the rank.
        possession_share: 1,
        // About 10% of a regular presser's season of pressures.
        counterpress_pct: 50,
        // One cross then moves the rate by about 3 points; 41 full-backs and 48 wide players of 2015/16
        // clear it. The usual 10% of a season would be about 6, too few.
        cross_accuracy_pct: 30,
      } as Readonly<Record<string, number>>,
      'Design choice (2c): about 10% of a full-time player season of the denominator event; revisit against the pl1516 attempt distribution.',
    ),
    /**
     * Possession adjustment of tackles and interceptions: factor = 2 / (1 + e^(-slope x (p - centre))),
     * p the team's share of passes (0-100) while the player was on the pitch, weighted by minutes per match.
     */
    possessionAdjustment: tunable(
      { centre: 50, slope: 0.1 },
      "StatsBomb's published possession adjustment (StatsBomb blog archive): factor 1 at 50%, about 1.64 at 65%, about 0.36 at 35%.",
    ),
  },
  /**
   * Empirical-Bayes shrinkage of per-90 and rate metrics. Read by the pipeline's player transforms, so
   * it must stay import-free (Node loads this file directly, see transforms/player/config.ts).
   */
  shrinkage: {
    /** Minutes a player needs before they get a shrunk estimate and interval at all (the per-90 bar is 900). */
    minMinutes: tunable(
      300,
      'Design choice (round 6): about three full matches. Below it the interval is mostly the prior, so showing it adds nothing; the shrinkage priors are fitted on players above this bar.',
    ),
  },
  /**
   * Split-half reliability of the per-90 metrics. Read by the pipeline's player transforms, so
   * it must stay import-free (Node loads this file directly, see transforms/player/config.ts).
   */
  reliability: {
    /** Minutes a player needs in EACH half of his matches (odd and even matches by date) to enter the split-half pool. */
    minHalfMinutes: tunable(
      450,
      'Design choice (Q5): half of the 900-minute league bar, so every player in the pool is also eligible for a published per-90; revisit if a league pool drops under minPlayers.',
    ),
    /** Minutes of a full league season (38 matches of 90); a metric needing more is luck-heavy within one season. */
    seasonMinutes: tunable(
      3420,
      'Design choice (round 4): 38 league matches x 90 minutes. A player cannot play more in one competition-season, so a metric that needs longer to be reliable gets one shared "luck-heavy" note instead of a per-player small-sample flag.',
    ),
    /** Reliability the "minutes to reliable" figure aims for (Pearson r of a full-length measure). */
    targetR: tunable(
      0.7,
      'Common psychometric rule of thumb for "acceptable" reliability; Spearman-Brown gives the minutes at which a per-90 reaches it. Revisit if the figures look too strict.',
    ),
    /** Players needed in the pool before a split-half correlation is reported at all. */
    minPlayers: tunable(
      10,
      'Design choice (Q5): a Pearson r over fewer than ten players is dominated by one or two of them; the row stays with a NULL r so a screen can say why.',
    ),
  },
  /** Game-state (winning / drawing / losing) splits of the per-90 metrics. */
  gameState: {
    /** Minutes in a state below which its per-90 is flagged as a small sample on the card. */
    minStateMinutes: tunable(
      180,
      'Design choice (Q5): two full matches in one state; below it a per-90 moves by a third on a single action.',
    ),
  },
  /** Recommended-action gates and suggested scouting targets (Q6, Q9). */
  actions: {
    /** Evidence items, from different metrics, an action needs; a single-signal action is dropped. */
    minEvidence: tunable(
      2,
      'Design choice (Q6): one figure is an observation, two independent figures are a recommendation; revisit if too few actions fire on real data.',
    ),
    /** Minutes of ranked players a position group needs before it can lead to a position action. */
    minPositionMinutes: tunable(
      450,
      'Design choice (Q6): equal to team.minGroupMinutes, so the action gate never lets through a group the percentile gate already refused; kept separate so it can be raised alone.',
    ),
    /** Total non-penalty xG a team needs before its set-piece share is read as reliance. */
    minTotalXg: tunable(
      10,
      'Design choice (Q6): a share of under ten xG is two or three shots; the 40% cut then moves on a single chance.',
    ),
    /** Suggested targets listed per weak position group. */
    maxTargets: tunable(
      3,
      'Design choice (Q9): matches teamView.scoutCandidateCount, the three names the action asks a scout to shortlist.',
    ),
    /**
     * What a weak group's first list of targets is: one equal average of the group's key metrics
     * (`all_round`) or the best of each player type (`by_type`).
     */
    targetRule: tunable(
      'all_round' as 'all_round' | 'by_type',
      'Rule fixed in docs/redesign/PLAYER_TYPES_PLAN.md: stays all_round unless the types pass the test on three unseen leagues.',
    ),
  },
  /** Wyscout progressive pass/carry rule (PLAN §9), distances toward the goal centre. */
  progressive: {
    /** StatsBomb coordinates are yards; the Wyscout thresholds are metres. */
    yardsPerMetre: tunable(1.0936, 'PLAN §9 progressive row: x1.0936 converts metres to yards.'),
    /** Gain needed when start and end are both in the own half. */
    ownHalfMetres: tunable(
      30,
      'Wyscout definition (PLAN §9): 30 m closer to goal inside the own half.',
    ),
    /** Gain needed when the move crosses the halfway line. */
    crossHalvesMetres: tunable(
      15,
      'Wyscout definition (PLAN §9): 15 m closer to goal when crossing halves.',
    ),
    /** Gain needed when start and end are both in the opponent half. */
    oppHalfMetres: tunable(
      10,
      'Wyscout definition (PLAN §9): 10 m closer to goal inside the opponent half.',
    ),
  },
  /**
   * Team-metric rules (PLAN §9 PPDA..weak positions rows). Read by the pipeline's team
   * transforms, so this block must stay import-free like the rest of the file.
   */
  team: {
    /** Opponent's own share of the pitch in which their passes count toward PPDA, as an x ceiling in their frame. */
    ppdaZoneMaxX: tunable(
      72,
      'PLAN §9 PPDA row: the opponent own 60% of a 120-yard pitch (x <= 72 in their frame).',
    ),
    /** x floor (acting-team frame) of the final third, for field tilt. */
    finalThirdMinX: tunable(
      80,
      'PLAN §9 field-tilt row: the final third of a 120-yard pitch starts at x = 80.',
    ),
    /** Play patterns that are set pieces; directness measures open play only. */
    setPiecePlayPatterns: tunable(
      [
        'From Corner',
        'From Free Kick',
        'From Throw In',
        'From Goal Kick',
        'From Kick Off',
      ] as readonly string[],
      'PLAN §9 directness row (open-play passes and carries); the listed StatsBomb play patterns are the dead-ball restarts.',
    ),
    /** A possession won this close to the opponent's goal (metres, along the pitch) is a high turnover. */
    highTurnoverMetres: tunable(
      40,
      "StatsBomb's high-turnover definition: a possession that starts in open play 40 m or less from the opponent's goal.",
    ),
    /** Play patterns of a possession that count as open play for high turnovers. */
    highTurnoverPlayPatterns: tunable(
      ['Regular Play', 'From Counter'] as readonly string[],
      'StatsBomb play patterns of possessions won from the opponent in open play; every other pattern starts from a restart or the keeper.',
    ),
    /** Seconds after a restart in which a shot still counts as that set piece. */
    setPieceWindowSeconds: tunable(
      20,
      "pl1516: centre-backs, who shoot mostly from set pieces, take 21% of shots 15 to 20 s after a corner and 9% at 20 to 30 s (free kicks 6% and 3%; 1% in open play). Chosen after looking at this season's league-wide timing.",
    ),
    /** x floor (acting-team frame) of a free-kick pass that starts a set piece. */
    setPieceFreeKickMinX: tunable(
      60,
      "The opponent's half of a 120-yard pitch. pl1516: centre-backs take about 2% of the shots that follow a free kick from a team's own half.",
    ),
    /** x floor (acting-team frame) a throw-in is taken from to be a long throw. */
    setPieceLongThrowMinX: tunable(
      80,
      'pl1516: after other throw-ins shots look like open play (centre-backs 1 to 3%); after a final-third throw into the box they take about 10%.',
    ),
    /** The penalty area a long throw must land in (yards, acting-team frame). */
    setPieceBoxMinX: tunable(102, 'StatsBomb pitch: the penalty area starts 18 yards from goal.'),
    setPieceBoxMinY: tunable(
      18,
      'StatsBomb pitch: the near edge of the 44-yard wide penalty area.',
    ),
    setPieceBoxMaxY: tunable(62, 'StatsBomb pitch: the far edge of the 44-yard wide penalty area.'),
    /** Times each team's matches are resampled for the likely range of a set-piece rank. */
    setPieceResamples: tunable(
      2000,
      'Design choice: enough draws that the 10th and 90th percentile rank stay put; a build computes them in seconds.',
    ),
    /** Central share of the likely range, for set-piece ranks and goals. */
    setPieceRange: tunable(
      0.8,
      'Design choice: the 80% interval used elsewhere for ranges. pl1516: 37 of 40 team set-piece goal totals fell inside it in a trial.',
    ),
    /** Seed of the resampling, so two builds of the same data agree. */
    setPieceSeed: tunable(1516, 'Arbitrary fixed seed; any value serves, it must only not change.'),
    /** Goals above which the Poisson-total comparison folds its tail into one bucket. */
    poissonMaxGoals: tunable(
      20,
      'Design choice (2d): a team total above 20 goals has probability below 1e-8 at any realistic xG; the tail is folded in, not dropped.',
    ),
    /** Minutes a team position group needs before a strength is published. */
    minGroupMinutes: tunable(
      450,
      'PLAN §9 weak-positions row (groups with < 450 total minutes are not scored): five full matches of one player.',
    ),
  },
  teamView: {
    /** Hero KPIs shown on a team page, picked by the most extreme league rank. */
    heroKpiCount: tunable(
      3,
      'PLAN §8 row 4.5: HeroKpis shows 3, picked by most extreme league rank.',
    ),
    /** Weighted percentile at or below which a position group is called weak. */
    weakPositionPercentile: tunable(
      33,
      'Design choice (4c): bottom third of the competition. pl1516 group minima sit at 24-35, so a bottom-quartile cut would flag almost no team.',
    ),
    /** Weighted percentile at or above which a position group is called a strength. */
    strongPositionPercentile: tunable(
      67,
      'Design choice (4c): top third of the competition, the mirror of the weak cut.',
    ),
    /** Candidates the "weak position" action asks a scout to shortlist. */
    scoutCandidateCount: tunable(
      3,
      'Design choice (4c): matches player.highlightCount; three names fit a shortlist column.',
    ),
    /** Goals of finishing above (or below) xG at which the bridge bar is called out. */
    finishingActionGoals: tunable(
      5,
      'Design choice (4c): about one standard deviation of the finishing bar across pl1516 teams (sd 5.1 goals, n = 20).',
    ),
    /** Points between xPts and actual points at which the points rule fires. */
    pointsGapActionPoints: tunable(
      7,
      'Design choice (4c): about one standard deviation of (xPts - Pts) across pl1516 teams (sd 7.4 points, n = 20).',
    ),
    /** Share of non-penalty xG from corners and free-kick sequences above which a team is called set-piece reliant. */
    setPieceXgShare: tunable(
      0.4,
      'Design choice (4c): pl1516 teams run 28-45% (median 35%, sd 5.7 points of share), so 40% is about one standard deviation above the median.',
    ),
    /** Play patterns counted as set-piece sequences for the reliance share. */
    setPiecePlayPatterns: tunable(
      ['From Corner', 'From Free Kick'] as readonly string[],
      'Design choice (4c): sequences that start from a dead ball the team wins in the final third; throw-ins and goal kicks are restarts, not chance creators.',
    ),
    /** Smallest match-to-match change in a team's xPts worth flagging, in points. */
    matchXptsStepMinAbs: tunable(
      1.5,
      'Design choice (4c): half of the 3-point maximum, a swing from a likely win to a likely loss; a per-match xPts rarely moves by less without being noise.',
    ),
    /** Most actions listed on the team page. */
    maxActions: tunable(6, 'Design choice (4c): one screen of actions; the rest would be noise.'),
  },
  squadLab: {
    /** Rounding step of per-match xG figures on the estimate panel. */
    xgRoundingStep: tunable(0.1, 'PLAN section 8 row 4.6: estimates are rounded to 0.1 xG per 90.'),
    /** Rounding step of season goal figures on the estimate panel. */
    goalsRoundingStep: tunable(
      0.5,
      'PLAN section 8 row 4.6: season estimates are rounded to 0.5 goals.',
    ),
    /** Starting value of the minutes-share slider: share of the slot's 90 minutes the incoming player plays. */
    minutesShareDefault: tunable(
      0.8,
      'Design choice (5b): a first-choice player in a 38-match league plays roughly four fifths of the minutes; the user moves it.',
    ),
    /** Lower bound of the minutes-share slider. */
    minutesShareMin: tunable(
      0.1,
      'Design choice (5b): below a tenth of a slot the estimate is smaller than its own rounding step.',
    ),
    /** Bounds and start of the adjustment slider (league-strength scale applied to the whole change). */
    adjustmentMin: tunable(
      0.5,
      'Design choice (5b): halving the change is the harshest league-strength discount offered.',
    ),
    adjustmentMax: tunable(1.5, 'Design choice (5b): the mirror of the lower bound.'),
    adjustmentDefault: tunable(
      1,
      'Neutral: no league-strength adjustment unless the user asks for one.',
    ),
    /** Standard deviations either side of the estimate that the range spans. */
    rangeStdErrors: tunable(
      1.2816,
      'Round 6: the z of an 80% interval, so the range is the 80% posterior predictive interval (ml/shrinkage); its coverage is checked on an odd/even split in the shrinkage model card.',
    ),
  },
  replay: {
    /** Playback speeds the stream accepts (x real time). */
    speeds: tunable(
      [1, 5, 20] as readonly number[],
      'PLAN D5 / section 7: speed is one of 1, 5 or 20.',
    ),
    /**
     * Longest stretch of match time one gap between two events may take, in match-time ms before
     * the speed divisor. Longer dead time (an injury stoppage, a VAR check) is compressed so a
     * 1x stream never sits silent long enough for a proxy to drop the connection.
     */
    maxGapMs: tunable(
      15_000,
      'Design choice (5c): idle proxies close SSE connections after 30-60 s; 15 s of match time keeps 1x well under that.',
    ),
    /** Rolling window of the momentum series (summed xT per team). */
    momentumWindowMs: tunable(
      300_000,
      'PLAN section 8 row 4.8: momentum is rolling xT over 5 minutes.',
    ),
    /** A pair of players is joined by a pass-network edge once they have exchanged this many completed passes. */
    passNetworkMinPasses: tunable(
      3,
      'PLAN section 8 pitch library: PassNetwork draws edges for at least N passes; 3 keeps a one-off pass from reading as a link (5d design choice).',
    ),
    /** Events the replay feed keeps on screen. */
    eventFeedSize: tunable(
      14,
      'Design choice (5d): enough recent play to follow at 20x without the list outgrowing the pitch.',
    ),
    /** Each side of a substitution needs at least this much play before the impact is shown. */
    subImpactMinWindowMs: tunable(
      600_000,
      'PLAN section 8 row 4.8: sub impact is n/a with less than 10 minutes either side.',
    ),
    /** How often a frame refreshes the sub-impact figures while the windows grow. */
    subImpactRefreshMs: tunable(
      60_000,
      'Design choice (5c): the windows grow a minute at a time, and a payload per event would resend the same figures 20 times a minute.',
    ),
    /** Concurrent replay streams one IP may hold. */
    maxStreamsPerIp: tunable(4, 'PLAN section 7: replay allows 4 concurrent streams per IP.'),
    /** Match moments: which attacks are listed and how each is labelled (docs/METRICS.md). */
    moments: {
      /** Longest move, winning the ball to the shot, that the clock alone makes a counter-attack. */
      counterMaxSeconds: tunable(
        15,
        "pl1516: StatsBomb's From Counter label misses clear counter-attacks, such as Vardy's goal against Manchester United. Set after looking at this season's moves.",
      ),
      /** A counter-attack by the clock must start short of this x (acting team's frame). */
      counterMaxStartX: tunable(60, "The team's own half of a 120-yard pitch."),
      /** Longest move from a high ball win to the shot. */
      highWinMaxSeconds: tunable(
        15,
        'Design choice: the same window as a counter-attack, so the two labels differ only in where the ball was won.',
      ),
      /** Completed passes that make a move a patient build-up. */
      buildUpMinPasses: tunable(
        10,
        'Design choice: the ten passes commonly used to define a build-up attack.',
      ),
      /** How many events before a penalty kick its foul is looked for. */
      penaltyCauseLookback: tunable(
        40,
        'pl1516: the foul is within this many events of the kick for all 91 penalties.',
      ),
      /** How many events before the move the opponent's loss of the ball is looked for. */
      lostByLookback: tunable(
        10,
        'Design choice: far enough to pass over the pressures and duels around a turnover; further back the loss may not be the one that started the move, so none is named.',
      ),
      /** Steps of a long move that are numbered on the pitch; earlier ones fold away. */
      visibleSteps: tunable(8, 'Design choice: more numbered discs than this overlap on a phone.'),
    },
  },
  /** Match page: the stats panel, the ScoutLens match rating and the replay's followed players. */
  match: {
    /** A shot at or above this xG is a "big chance" (match stats and the Chances created map). */
    bigChanceXg: tunable(
      0.3,
      'Design choice (round 3): StatsBomb-style big chance starts around 0.3 xG; revisit if the pl1516 share of big chances looks off.',
    ),
    /** Followed players on the replay page (also the URL `?follow=` limit). */
    maxFollowedPlayers: tunable(
      5,
      'Design choice (round 3): five cards fit beside the pitch on a laptop without scrolling past the pitch.',
    ),
    rating: {
      /** Starting point of every rating; a quiet, error-free game stays near it. */
      base: tunable(6, 'Design choice (round 3): 6.0 reads as "did the job" on a 0-10 scale.'),
      /** Fewer minutes than this and the player gets no rating at all. */
      minMinutes: tunable(
        10,
        'Round 3 plan: under 10 minutes there is too little play to rate, so the rating is null.',
      ),
      /** The rating never leaves this range. */
      min: tunable(3, 'Round 3 plan: clamp floor.'),
      max: tunable(10, 'Round 3 plan: clamp ceiling.'),
      /** Points per yellow card and per red card (a second yellow counts as a red). */
      yellowCard: tunable(-0.5, 'Design choice (round 3): a booking costs half a point.'),
      redCard: tunable(-2, 'Design choice (round 3): a sending-off costs two points.'),
      /**
       * Points per unit of each component, by position group. Goals and assists are rewarded
       * above their expected values (xG, xA) so a finisher is rewarded for the quality of the
       * chance as well as the result; defensive actions weigh more for defenders.
       */
      weights: tunable(
        {
          GK: { goal: 1.5, xg: 0.5, assist: 1.0, xa: 0.8, xt: 2, defensive: 0.15, turnover: -0.1 },
          CB: {
            goal: 1.5,
            xg: 0.8,
            assist: 1.0,
            xa: 1.0,
            xt: 2.5,
            defensive: 0.2,
            turnover: -0.15,
          },
          FB: {
            goal: 1.4,
            xg: 0.8,
            assist: 1.0,
            xa: 1.2,
            xt: 2.5,
            defensive: 0.18,
            turnover: -0.12,
          },
          DM_CM: {
            goal: 1.3,
            xg: 0.9,
            assist: 1.0,
            xa: 1.2,
            xt: 2.5,
            defensive: 0.15,
            turnover: -0.12,
          },
          AM_W: {
            goal: 1.1,
            xg: 1.0,
            assist: 0.9,
            xa: 1.3,
            xt: 2.5,
            defensive: 0.12,
            turnover: -0.08,
          },
          ST: {
            goal: 1.0,
            xg: 1.1,
            assist: 0.8,
            xa: 1.2,
            xt: 2.5,
            defensive: 0.1,
            turnover: -0.08,
          },
        } as Readonly<
          Record<
            'GK' | 'CB' | 'FB' | 'DM_CM' | 'AM_W' | 'ST',
            {
              goal: number;
              xg: number;
              assist: number;
              xa: number;
              xt: number;
              defensive: number;
              turnover: number;
            }
          >
        >,
        'Design choice (round 3), not fitted to any data: attackers earn most from goals and chance quality, defenders from defensive actions and moving the ball forward. Revisit after reading real match ratings.',
      ),
    },
  },
  ai: {
    /** Share of a provider's free daily limits at which calls stop (PLAN D13: 80%), leaving headroom for other users of the same org key. */
    budgetStopFraction: tunable(0.8, 'PLAN D13: stop at 80% of the provider free limits.'),
    /** Groq free-plan requests per day for the gpt-oss models. */
    groqRequestsPerDay: tunable(
      1000,
      'Groq rate-limits docs (console.groq.com/docs/rate-limits), re-read 8 Dec 2026: gpt-oss-20b and 120b RPD 1K. Per organisation; override with LLM_GROQ_RPD. ADR 0011.',
    ),
    /** Groq free-plan tokens per day for the gpt-oss models. */
    groqTokensPerDay: tunable(
      200_000,
      'Groq rate-limits docs, 8 Dec 2026: TPD 200K. Override with LLM_GROQ_TPD. ADR 0011.',
    ),
    /** Gemini Flash-Lite free-tier requests per day, per API key. */
    geminiRequestsPerDay: tunable(
      500,
      'UNVERIFIED: the Google rate-limits page lists no Flash-Lite figure (8 Dec 2026); 500 is the third-party reading in PLAN D12. Override with LLM_GEMINI_RPD. ADR 0011.',
    ),
    /** Gemini Flash-Lite free-tier requests per minute, per API key. */
    geminiRequestsPerMinute: tunable(
      15,
      'UNVERIFIED: third-party reading of the Flash-Lite free tier (about 15 RPM); Google shows the real figure per project in AI Studio. Override with LLM_GEMINI_RPM. ADR 0011.',
    ),
    /** Failures in a row that open a provider's circuit. */
    breakerFailureThreshold: tunable(
      3,
      'PLAN section 10: 3 consecutive provider failures open the circuit.',
    ),
    /** How long an open circuit refuses calls. */
    breakerOpenMs: tunable(300_000, 'PLAN section 10: circuit open for 5 minutes.'),
    /** Longest wait between retries of a 429/5xx. */
    retryBackoffCapMs: tunable(
      8_000,
      'Skill references/llm-config.md: exponential backoff capped at 8s.',
    ),
    /** First retry delay; doubles each attempt up to the cap. */
    retryBackoffBaseMs: tunable(
      500,
      'Design choice (6a): 0.5s, 1s, 2s, 4s, 8s reaches the cap in five tries, inside the 8K TPM minute window.',
    ),
    /** Most time one call may spend waiting out a provider's rate limit (its Retry-After), across all retries. */
    rateLimitWaitMaxMs: tunable(
      40_000,
      'Measured 10 Dec 2026: Groq free tier gpt-oss-120b allows 8K tokens per minute and a chat round sends 3-4.6K, so a second or third round hits 429 with a reset of up to ~35s. Waiting it out beats failing; a longer wait (a daily limit) fails at once.',
    ),
    /** Characters per token used to estimate a prompt before the provider reports real usage. */
    charsPerTokenEstimate: tunable(
      4,
      'Common English-text rule of thumb; only used by the pre-call budget check, never billed.',
    ),
    /** Narration/ask-why calls in flight at once; PLAN section 4 `p-limit(LLM_NARRATION_CONCURRENCY)`. */
    narrationConcurrency: tunable(
      2,
      'Design choice (6b): a profile page asks for about eight cards at once; two in flight stays inside the Groq free tier 8K tokens-per-minute window (ADR 0011) without serialising the page.',
    ),
    /** Cached narrations kept in memory (LRU, no TTL: the key already carries data_version and prompt_version). */
    narrationCacheEntries: tunable(
      2_000,
      'Design choice (6b): about 40 pages of cards; each entry is under 2 KB, so the cache stays under 4 MB.',
    ),
    /** Figures a card may offer the model as placeholders. */
    narrationWideIntervalPoints: tunable(
      40,
      'Design choice (round 6): an 80% percentile interval at least this many points wide (say 30th to 70th) cannot place the player in a band, so the narration is told to hedge it like a thin sample.',
    ),
    narrationMaxFacts: tunable(
      60,
      'Design choice (6b): the widest card (a 12-metric radar with value and percentile) offers 24 figures; 60 leaves headroom and caps the prompt near 1.5K tokens.',
    ),
    /** Rows of a card read for figures (table cards can hold hundreds). */
    narrationMaxRows: tunable(
      25,
      'Design choice (6b): same cap as the chat tool row limit (PLAN section 10, query_matches 25 rows).',
    ),
    /** Output cap for a narration reply, in tokens. */
    narrationMaxOutputTokens: tunable(
      400,
      'Design choice (6b): 320 characters is about 80 tokens; the rest is headroom for the JSON wrapper and gpt-oss reasoning.',
    ),
    /** Narration requests per minute per IP. */
    narratePerMin: tunable(
      60,
      'Design choice (6b): a profile loads about 8 cards, so 60 allows several page loads a minute; cache hits still count.',
    ),
    /** Describe-search requests per minute per IP. */
    searchIntentPerMin: tunable(
      10,
      'Design choice (round 5): one typed description is one cheap model call and a scout rarely sends more than a few a minute; the PLAN section 7 rule is to throttle AI routes harder than reads.',
    ),
    /** Output cap for a description-search reply, in tokens. */
    searchIntentMaxOutputTokens: tunable(
      500,
      'Design choice (round 5): the filter object is about 100 tokens (six metric ids with weights and floors at most); the rest is headroom for the JSON wrapper and gpt-oss reasoning.',
    ),
    /** Description-search answers kept in memory. */
    searchIntentCacheEntries: tunable(
      200,
      'Design choice (round 5): an answer is a few hundred bytes, so 200 costs well under a megabyte and covers the repeats of a session; the key carries the prompt version and catalog hash, so nothing goes stale.',
    ),
    /** Weight given to a metric the model picked when the text states no weight. */
    searchIntentDefaultWeight: tunable(
      2,
      'Design choice (round 5): the middle of the 1 to 3 scale, so a metric the scout named without a weight counts more than a nice-to-have and less than a defining one; shown in the notes.',
    ),
    /** Oldest age the word "young" means in the rules matcher. */
    searchIntentYoungAgeMax: tunable(
      23,
      'Design choice (round 5): under-23 is the usual "young player" line in recruitment; the Home age filter is editable, so it is a starting point, not a verdict.',
    ),
    /** Ask-why requests per minute per IP. */
    whyPerMin: tunable(
      12,
      'Design choice (6b): user-initiated and costlier than narration; PLAN section 7 throttles AI routes harder than reads.',
    ),
    /** Share of a series' typical magnitude a step must reach to be named in an Ask-why answer. */
    whyStepMinShare: tunable(
      0.25,
      'Design choice (6b): card series have unknown units (per-90 tenths, counts), so the floor scales with the series; a quarter of the typical value skips wobble and keeps real swings (the form trend floor is 0.15 for per-90 xG).',
    ),
    /** Longest user question accepted by the AI routes, in characters. */
    userInputMaxChars: tunable(500, 'PLAN section 10: user input is capped at 500 characters.'),
    /** Chat requests per minute per IP. */
    chatPerMin: tunable(
      6,
      'PLAN section 7: the ai-chat throttler is 6 per minute; a chat turn costs up to agentMaxRounds model calls.',
    ),
    /** Streamed chat requests per minute per IP (POST /ai/chat/stream). */
    chatStreamPerMin: tunable(
      6,
      'Design choice (round 5): the stream runs the same loop as POST /ai/chat, so it gets the same budget, counted separately so a fallback to the JSON route is not throttled by the stream that just failed.',
    ),
    /** Streamed chat turns one address may hold open at once. */
    chatStreamConcurrency: tunable(
      1,
      'Design choice (round 5): a turn makes up to five sequential model calls; one open stream per address mirrors investigate and the Stop button ends it.',
    ),
    /** Messages of history the chat agent reads (the client resends them). */
    agentMaxTurns: tunable(
      6,
      'PLAN section 4 (loop.py row): 6-turn history cap, so a long conversation cannot grow the prompt past the free-tier tokens-per-minute window.',
    ),
    /** Model rounds (tool-calling steps) per chat turn before the agent must answer from what it has. */
    agentMaxRounds: tunable(
      5,
      'Design choice (6c): search, profile, similar, compare and one spare is the longest useful chain; every extra round is a billed call.',
    ),
    /** Tool calls honoured in one model round; the rest are answered with an error result. */
    agentMaxToolCallsPerRound: tunable(
      3,
      'Design choice (6c): a comparison needs at most three lookups; bounds the cost of a model that fans out.',
    ),
    /** Rows of a tool result offered to the model as figures. */
    agentToolMaxRows: tunable(
      10,
      'Design choice (6c): ten players is a readable shortlist and keeps a tool result near 1.5K tokens (PLAN section 10 caps query_matches at 25).',
    ),
    /** Characters of one tool result sent back to the model. */
    agentToolOutputMaxChars: tunable(
      6_000,
      'Design choice (6c): about 1.5K tokens per result; with three results and the brief a turn stays under the Groq 8K tokens-per-minute window (ADR 0011).',
    ),
    /** Charts the agent may emit in one turn. */
    agentMaxChartsPerTurn: tunable(
      2,
      'Design choice (6c): one chart answers a question; a second allows a comparison; more is a dashboard, not an answer.',
    ),
    /** Output cap for one agent model call, in tokens. */
    agentMaxOutputTokens: tunable(
      700,
      'Design choice (6c): a 600-character answer is about 150 tokens; the rest is headroom for tool-call JSON and gpt-oss reasoning.',
    ),
    /** Characters allowed in a chat answer. */
    agentAnswerMaxChars: tunable(
      700,
      'Design choice (6c): chat answers may run longer than a 320-character card commentary but stay a paragraph.',
    ),
    /** Sentences allowed in a chat answer. */
    agentAnswerMaxSentences: tunable(
      6,
      'Design choice (6c): two more than a card commentary; a comparison names two players and a difference.',
    ),
    /** Chat turns in flight at once. */
    chatConcurrency: tunable(
      2,
      'Design choice (6c): a turn makes up to five sequential calls; two at once stays inside the free-tier tokens-per-minute window.',
    ),
    /** Investigate requests per minute per IP. */
    investigatePerMin: tunable(
      2,
      'PLAN section 11 (Groq 8K TPM risk): investigate is throttled to 2 per minute per IP; one investigation is up to investigateMaxRounds model calls.',
    ),
    /** Model rounds (tool-calling steps) per investigation before it must answer. */
    investigateMaxRounds: tunable(
      6,
      'PLAN section 11: investigate loops run at most 6 rounds; chat stays at 5 because it needs no flagging step.',
    ),
    /** Investigations in flight at once. */
    investigateConcurrency: tunable(
      1,
      'Design choice (6d): an investigation makes up to seven sequential calls, so one at a time keeps the free-tier tokens-per-minute window usable for chat and narration.',
    ),
    /** Rows query_matches may return. */
    queryMatchesMaxRows: tunable(25, 'PLAN section 10: query_matches returns at most 25 rows.'),
    /** Flagged steps flag_series returns (biggest first). */
    flagSeriesMaxFlags: tunable(
      5,
      'Design choice (6d): five steps fit the 6 KPI / 5 row payload cap of PLAN section 11 and name the story without listing every wobble.',
    ),
    /** Smallest per-match expected-goals step flag_series reports for xg_for and xg_against. */
    flagSeriesXgStepMinAbs: tunable(
      0.75,
      'Design choice (6d): half of matchXptsStepMinAbs; a match xG moves in a narrower band than xPts (about 0 to 4 against 0 to 3 but rarely beyond 2), so 1.5 would never fire.',
    ),
    /** Most recent matches a query_matches call may look back over. */
    queryMatchesMaxLastN: tunable(
      40,
      'Design choice (6d): a 38-match league season plus two spare, so "the whole season" is expressible without an unbounded scan.',
    ),
  },
  /** Chat agent output shaping (Q8, Q10b). Model-call limits live in `ai.agent*`. */
  agent: {
    /** Rows kept on every card a chat tool returns, whether the model sees it or the user is shown it. */
    toolMaxCardRows: tunable(
      50,
      'Design choice (Q10b): a card the chat draws is a readable table, not a dump; fifty rows is two screens and 5x the rows the model is offered as figures (ai.agentToolMaxRows).',
    ),
    /** Follow-up questions offered after an answer. */
    maxFollowUps: tunable(
      3,
      'Design choice (Q8): three buttons fit under an answer without becoming a menu.',
    ),
  },
  heatmap: {
    /** Bin edge in yards: 5 gives the 24 x 16 grid of PLAN §6 over the 120 x 80 pitch. */
    binYards: tunable(5, 'PLAN §6 heatmap_bins is 24 x 16 over 120 x 80 yards.'),
  },
} as const;

export interface FlatTunable {
  readonly path: string;
  readonly provenance: string;
}

/** Flattens the registry so a test can assert provenance on every leaf. */
export function listTunables(registry: object = TUNABLES, prefix = ''): FlatTunable[] {
  const out: FlatTunable[] = [];
  for (const [key, entry] of Object.entries(registry)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (isTunable(entry)) {
      out.push({ path, provenance: entry.provenance });
    } else if (entry && typeof entry === 'object') {
      out.push(...listTunables(entry, path));
    }
  }
  return out;
}

function isTunable(entry: unknown): entry is Tunable<unknown> {
  return typeof entry === 'object' && entry !== null && 'value' in entry && 'provenance' in entry;
}
