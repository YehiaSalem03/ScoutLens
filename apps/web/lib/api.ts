/**
 * Typed API access for server components and the browser.
 *
 * One openapi-fetch client built from the generated paths, so a renamed query
 * parameter is a compile error here rather than a runtime 400. On the server we call the API
 * directly (API_URL); in the browser we call `/api/*`, which next.config.mjs rewrites to the API.
 */
import {
  createApiClient,
  type components,
  type Meta,
  type PlayerSearchPage,
} from '@scoutlens/api-client';
import type { Card, Dashboard } from '@scoutlens/shared';

export type { Meta, PlayerSearchPage };
export type PlayerSearchRow = PlayerSearchPage['items'][number];
export type Reliability = components['schemas']['ReliabilityDto_Output'];
export type ReliabilityRow = Reliability[number];
export type PlayerHeader = components['schemas']['PlayerHeaderDto_Output'];
export type SimilarResult = components['schemas']['SimilarResultDto_Output'];
export type SimilarRow = SimilarResult['results'][number];
export type RolesResult = components['schemas']['RolesResultDto_Output'];
export type RoleSummary = RolesResult['roles'][number];
export type AiStatus = components['schemas']['AiStatusDto_Output'];
export type LeagueTable = components['schemas']['LeagueTableDto_Output'];
export type LeagueRow = LeagueTable['rows'][number];
export type TeamSetPieces = components['schemas']['TeamSetPiecesDto_Output'];
export type SetPieceShot = TeamSetPieces['shots']['for'][number];
export type ReportPayload = Omit<components['schemas']['ReportPayloadDto_Output'], 'cards'> & {
  cards: Card[];
};
export type TeamHeader = components['schemas']['TeamHeaderDto_Output'];
export type SquadLineup = components['schemas']['SquadLineupDto_Output'];
export type LineupSlot = SquadLineup['slots'][number];
export type MatchSummary = components['schemas']['MatchListDto_Output'][number];
export type MatchDetail = components['schemas']['MatchDetailDto_Output'];
export type MatchStats = components['schemas']['MatchStatsDto_Output'];
export type MatchOutcome = components['schemas']['MatchOutcomesDto_Output'][number];
export type HardestGoal = NonNullable<components['schemas']['HardestGoalDto_Output']['goal']>;
export type MatchPlayerStats = MatchStats['players'][number];
export type MatchMoments = components['schemas']['MatchMomentsDto_Output'];
export type Moment = MatchMoments['moments'][number];
export type MomentStep = Moment['steps'][number];
export type MomentAction = MomentStep['actions'][number];
export type MomentPerson = NonNullable<Moment['player']>;
export type ReplayFrame = components['schemas']['ReplayFrameDto'];
export type SubImpact = NonNullable<ReplayFrame['sub_impact']>[number];
export type WhatIfBody = components['schemas']['WhatIfBodyDto'];
export type WhatIfResult = components['schemas']['WhatIfResultDto_Output'];
export type NarrationResult = components['schemas']['NarrationResultDto_Output'];
export type NarrationFact = NarrationResult['facts'][number];
export type CaseStudyResult = components['schemas']['CaseStudyResultDto_Output'];
export type CaseStudy = NonNullable<CaseStudyResult['study']>;
export type CaseStudyPlayer = CaseStudy['players'][number];
export type CaseStudyPick = CaseStudy['picks'][number];
export type CaseStudyRate = CaseStudy['rates'][number];

/** What POST /ai/search-intent made of a typed description: filters, notes and how it was read. */
export type SearchIntent = components['schemas']['SearchIntentResponseDto_Output'];

/** Which dashboard card an AI request is about; the server rebuilds the card, the client sends no figures. */
export interface CardScope {
  view: 'player' | 'team' | 'compare';
  id: number;
  comp: string;
  window?: string;
  /** `compare` only: every compared player's id, comma-separated, starting with `id`. */
  ids?: string;
}

/** Windows the team dashboard accepts (only the xPts-by-match card responds to it). */
export const TEAM_WINDOWS = ['last_5', 'last_10', 'season'] as const;
export type TeamWindow = (typeof TEAM_WINDOWS)[number];

/** Filters of GET /players/:id/similar; `comp` is the player's competition-season. */
export interface SimilarFilters {
  comp?: string;
  maxAge?: number;
  maxMinutes?: number;
  otherCompsOnly?: boolean;
}

/** The four pitch views of the profile (GET /players/:id/pitch/:kind). */
export const PITCH_KINDS = ['shots', 'touches', 'passes', 'creation', 'defensive'] as const;
export type PitchKind = (typeof PITCH_KINDS)[number];

/** Query accepted by GET /players/search (the generated contract is the source of truth). */
export interface SearchParams {
  q?: string;
  comp?: string;
  pos?: 'GK' | 'CB' | 'FB' | 'DM_CM' | 'AM_W' | 'ST';
  ageMin?: number;
  ageMax?: number;
  minMinutes: number;
  /** A role label from `/roles`. */
  role?: string;
  /** Rated midfielders only: holding midfielders, or box-to-box players and playmakers. */
  midfield?: 'six' | 'eight';
  /** Scored search: `metric_id:weight` pairs, weights 1 to 3. Needs `pos`. */
  weights?: string;
  /** Scored search: `metric_id:percentile` floors, 0 to 99. Needs `pos`. */
  min?: string;
  sort: string;
  /** What a metric sort ranks by: the season total (the API default) or the per-90 rate. */
  basis?: 'total' | 'per90';
  dir: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

/** A failed request, carrying the HTTP status so screens can tell "down" from "bad filter". */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function baseUrl(): string {
  return typeof window === 'undefined' ? (process.env.API_URL ?? 'http://localhost:3001') : '/api';
}

function client() {
  return createApiClient({ baseUrl: baseUrl() });
}

export async function fetchMeta(): Promise<Meta> {
  // Uncached: the page that calls this is already dynamic (it reads searchParams), and the
  // API answers /meta from its own per-data_version cache.
  const { data, error, response } = await client().GET('/meta', { cache: 'no-store' });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data;
}

/** How many minutes each metric needs before a per-90 is stable; the How it works page shows it. */
export async function fetchReliability(comp?: string): Promise<Reliability> {
  const { data, error, response } = await client().GET('/meta/reliability', {
    params: { query: comp ? { comp } : {} },
    cache: 'no-store',
  });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data;
}

/** Whether AI is on and, when it is not, why; read in the browser by the top-bar pill. */
export async function fetchAiStatus(): Promise<AiStatus> {
  const { data, error, response } = await client().GET('/ai/status', { cache: 'no-store' });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data;
}

export async function fetchPlayerSearch(params: SearchParams): Promise<PlayerSearchPage> {
  const { data, error, response } = await client().GET('/players/search', {
    params: { query: withoutUndefined(params) as never },
    cache: 'no-store',
  });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data;
}

/** Header of one player; null when the id is unknown (404), so the page can show not-found. */
export async function fetchPlayerHeader(id: number, comp?: string): Promise<PlayerHeader | null> {
  const { data, error, response } = await client().GET('/players/{id}', {
    params: { path: { id }, query: comp ? { comp } : {} },
    cache: 'no-store',
  });
  if (data) return data;
  if (response.status === 404) return null;
  throw new ApiError(JSON.stringify(error), response.status);
}

/**
 * The profile dashboard. The generated type is structurally the shared zod type (the API
 * validates its response with it), so it is narrowed here once instead of at every call site.
 */
export async function fetchPlayerDashboard(id: number, comp?: string): Promise<Dashboard> {
  const { data, error, response } = await client().GET('/players/{id}/dashboard', {
    params: { path: { id }, query: comp ? { comp } : {} },
    cache: 'no-store',
  });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data as unknown as Dashboard;
}

/** The printable report's payload; null when the player or season is unknown (404). */
export async function fetchPlayerReport(id: number, comp?: string): Promise<ReportPayload | null> {
  const { data, error, response } = await client().GET('/players/{id}/report', {
    params: { path: { id }, query: comp ? { comp } : {} },
    cache: 'no-store',
  });
  if (data) return data as unknown as ReportPayload;
  if (response.status === 404) return null;
  throw new ApiError(JSON.stringify(error), response.status);
}

export async function fetchPitchCard(id: number, kind: PitchKind, comp?: string): Promise<Card> {
  const { data, error, response } = await client().GET('/players/{id}/pitch/{kind}', {
    params: { path: { id, kind }, query: comp ? { comp } : {} },
    cache: 'no-store',
  });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data as unknown as Card;
}

export async function fetchSimilar(id: number, filters: SimilarFilters): Promise<SimilarResult> {
  const { data, error, response } = await client().GET('/players/{id}/similar', {
    params: {
      path: { id },
      query: withoutUndefined({
        comp: filters.comp,
        maxAge: filters.maxAge,
        maxMinutes: filters.maxMinutes,
        otherCompsOnly: filters.otherCompsOnly ? ('true' as const) : undefined,
      }),
    },
    cache: 'no-store',
  });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data;
}

export async function fetchRoles(
  comp: string | undefined,
  pos: PlayerHeader['position_group'],
): Promise<RolesResult> {
  const { data, error, response } = await client().GET('/roles', {
    params: { query: withoutUndefined({ comp, pos: pos ?? undefined }) },
    cache: 'no-store',
  });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data;
}

/** The compare dashboard for 2-3 players (radar_overlay, metric_table, shot_maps). */
export async function fetchCompare(ids: readonly number[], comp?: string): Promise<Dashboard> {
  const { data, error, response } = await client().GET('/compare', {
    params: { query: { ids: ids.join(','), ...(comp ? { comp } : {}) } },
    cache: 'no-store',
  });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data as unknown as Dashboard;
}

/** The scored case study; `available` is false, with a reason, when this database has no results. */
export async function fetchCaseStudy(): Promise<CaseStudyResult> {
  const { data, error, response } = await client().GET('/case-study', { cache: 'no-store' });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data;
}

export async function fetchLeagueTable(comp?: string): Promise<LeagueTable | null> {
  const { data, error, response } = await client().GET('/teams', {
    params: { query: comp ? { comp } : {} },
    cache: 'no-store',
  });
  if (data) return data;
  if (response.status === 404) return null;
  throw new ApiError(JSON.stringify(error), response.status);
}

/** Header of one team; null when the team or competition-season is unknown (404). */
export async function fetchTeamHeader(id: number, comp?: string): Promise<TeamHeader | null> {
  const { data, error, response } = await client().GET('/teams/{id}', {
    params: { path: { id }, query: comp ? { comp } : {} },
    cache: 'no-store',
  });
  if (data) return data;
  if (response.status === 404) return null;
  throw new ApiError(JSON.stringify(error), response.status);
}

export async function fetchTeamDashboard(
  id: number,
  comp: string,
  window: TeamWindow,
): Promise<Dashboard> {
  const { data, error, response } = await client().GET('/teams/{id}/dashboard', {
    params: { path: { id }, query: { comp, window } },
    cache: 'no-store',
  });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data as unknown as Dashboard;
}

/** The set-piece shots, targets and takers of one team. */
export async function fetchTeamSetPieces(id: number, comp: string): Promise<TeamSetPieces> {
  const { data, error, response } = await client().GET('/teams/{id}/set-pieces', {
    params: { path: { id }, query: { comp } },
    cache: 'no-store',
  });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data;
}

/** Lineup of a team for the squad lab; null when the team or competition-season is unknown (404). */
export async function fetchLineup(id: number, comp?: string): Promise<SquadLineup | null> {
  const { data, error, response } = await client().GET('/teams/{id}/lineup', {
    params: { path: { id }, query: comp ? { comp } : {} },
    cache: 'no-store',
  });
  if (data) return data;
  if (response.status === 404) return null;
  throw new ApiError(JSON.stringify(error), response.status);
}

export async function postWhatIf(body: WhatIfBody): Promise<WhatIfResult> {
  const { data, error, response } = await client().POST('/squad-lab/whatif', { body });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data;
}

function withoutUndefined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** Matches of a competition-season, newest first (GET /matches); `comp` omitted = the API default. */
export async function fetchMatches(comp?: string): Promise<MatchSummary[]> {
  const { data, error, response } = await client().GET('/matches', {
    params: { query: comp ? { comp } : {} },
    cache: 'no-store',
  });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data;
}

/** Every match of a competition-season as the chances of a home win, a draw and an away win. */
export async function fetchMatchOutcomes(comp?: string): Promise<MatchOutcome[]> {
  const { data, error, response } = await client().GET('/matches/outcomes', {
    params: { query: comp ? { comp } : {} },
    cache: 'no-store',
  });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data;
}

/** A team's goal from the lowest xG, penalties and own goals aside; null when it has none. */
export async function fetchHardestGoal(team: number, comp?: string): Promise<HardestGoal | null> {
  const { data, error, response } = await client().GET('/matches/hardest-goal', {
    params: { query: { team, ...(comp ? { comp } : {}) } },
    cache: 'no-store',
  });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data.goal;
}

/** One match with lineups and substitutions; null when the id is unknown (404). */
export async function fetchMatch(id: number): Promise<MatchDetail | null> {
  const { data, error, response } = await client().GET('/matches/{id}', {
    params: { path: { id } },
    cache: 'no-store',
  });
  if (data) return data;
  if (response.status === 404) return null;
  throw new ApiError(JSON.stringify(error), response.status);
}

/** Full-time team and player stats of one match; null when the match is unknown (404). */
export async function fetchMatchStats(id: number): Promise<MatchStats | null> {
  const { data, error, response } = await client().GET('/matches/{id}/stats', {
    params: { path: { id } },
    cache: 'no-store',
  });
  if (data) return data;
  if (response.status === 404) return null;
  throw new ApiError(JSON.stringify(error), response.status);
}

/** The key moments of one match; null when the match is unknown or the replay is off (404). */
export async function fetchMatchMoments(id: number): Promise<MatchMoments | null> {
  const { data, error, response } = await client().GET('/matches/{id}/moments', {
    params: { path: { id } },
    cache: 'no-store',
  });
  if (data) return data;
  if (response.status === 404) return null;
  throw new ApiError(JSON.stringify(error), response.status);
}

/** Commentary for one card. Always resolves for a reachable API: AI being off is `available:false`, not an error. */
export async function fetchNarration(scope: CardScope, cardId: string): Promise<NarrationResult> {
  const { data, error, response } = await client().POST('/ai/narrate', {
    body: {
      view: scope.view,
      id: scope.id,
      ...(scope.comp ? { comp: scope.comp } : {}),
      ...(scope.window ? { window: scope.window } : {}),
      ...(scope.ids ? { ids: scope.ids } : {}),
      card_id: cardId,
    },
  });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data;
}

/** "Ask why" on one card; `question` is optional free text (the API caps and cleans it). */
export async function fetchWhy(
  scope: CardScope,
  cardId: string,
  question?: string,
): Promise<NarrationResult> {
  const { data, error, response } = await client().POST('/ai/why', {
    body: {
      view: scope.view,
      id: scope.id,
      ...(scope.comp ? { comp: scope.comp } : {}),
      ...(scope.window ? { window: scope.window } : {}),
      ...(scope.ids ? { ids: scope.ids } : {}),
      card_id: cardId,
      ...(question ? { question } : {}),
    },
  });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data;
}

/**
 * Reads a typed description into search filters. Always resolves for a reachable API: the AI being
 * off is `source: "rules"`, not an error. The sentence is sent once and never stored in a URL.
 */
export async function fetchSearchIntent(text: string, comp?: string): Promise<SearchIntent> {
  const { data, error, response } = await client().POST('/ai/search-intent', {
    body: { text, ...(comp ? { comp } : {}) },
  });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data;
}

export type ChatResponse = Omit<components['schemas']['ChatResponseDto_Output'], 'cards'> & {
  cards: Card[];
};
export type ChatToolTrace = ChatResponse['tools_used'][number];
export type ChatBlock = NonNullable<ChatResponse['blocks']>[number];
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}
export type ChatContext = NonNullable<components['schemas']['ChatRequestDto']['context']>;
export type ChatPersona = NonNullable<components['schemas']['ChatRequestDto']['persona']>;
/** The card the question is about; resent on every turn so follow-ups keep it in view. */
export type ChatFocus = NonNullable<components['schemas']['ChatRequestDto']['focus']>;

/**
 * One chat turn. The client resends the conversation (the server keeps none) and always gets a 200
 * for a well-formed request: AI being off is `available:false` with a computed notice, not an error.
 */
export async function postChat(
  messages: ChatMessage[],
  context?: ChatContext,
  persona?: ChatPersona,
  focus?: ChatFocus,
): Promise<ChatResponse> {
  const { data, error, response } = await client().POST('/ai/chat', {
    body: {
      messages,
      ...(context ? { context } : {}),
      ...(persona ? { persona } : {}),
      ...(focus ? { focus } : {}),
    },
  });
  if (!data) throw new ApiError(JSON.stringify(error), response.status);
  return data as ChatResponse;
}

/** One line of POST /ai/investigate's NDJSON body (the API's `InvestigateEvent`). */
export type InvestigateEvent =
  | { type: 'start'; team_id: number; question: string }
  | { type: 'step'; n: number; tool: string; handle: string | null; ok: boolean; note: string }
  | { type: 'answer'; response: ChatResponse }
  | { type: 'error'; message: string };

/** One line of POST /ai/chat/stream's NDJSON body (the API's `ChatEvent`). Progress only; no model text. */
export type ChatStreamEvent =
  | { type: 'start' }
  | { type: 'step'; n: number; tool: string; handle: string | null; ok: boolean; note: string }
  | { type: 'writing' }
  | { type: 'answer'; response: ChatResponse }
  | { type: 'error'; message: string };

const EVENT_TYPES = new Set(['start', 'step', 'writing', 'answer', 'error']);

/** Parses one NDJSON line; null for a line that is not an event, so a stray line never ends the stream. */
export function parseNdjsonLine<T extends { type: string }>(line: string): T | null {
  try {
    const value: unknown = JSON.parse(line);
    if (
      value &&
      typeof value === 'object' &&
      EVENT_TYPES.has((value as { type?: string }).type ?? '')
    )
      return value as T;
  } catch {
    // fall through
  }
  return null;
}

/**
 * POSTs `body` and calls `onEvent` for each NDJSON line as it arrives. Resolves when the stream
 * ends; throws ApiError for a non-200 start (unknown id, throttled) and rethrows an abort so the
 * caller can tell cancel from failure. Raw `fetch`, not the generated client: openapi-fetch
 * buffers the whole body.
 */
export async function readNdjsonStream<T extends { type: string }>(
  path: string,
  body: unknown,
  onEvent: (event: T) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(`${baseUrl()}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {}),
  });
  if (!response.ok || !response.body) {
    // The body carries the sentence to show for a refused request (429).
    const refusal = await response.text().catch(() => '');
    throw new ApiError(refusal || `${path} failed (${response.status})`, response.status);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffered = '';
  for (;;) {
    const { done, value } = await reader.read();
    buffered += decoder.decode(value, { stream: !done });
    const lines = buffered.split('\n');
    buffered = lines.pop() ?? '';
    for (const line of lines) {
      const event = line.trim() ? parseNdjsonLine<T>(line) : null;
      if (event) onEvent(event);
    }
    if (done) break;
  }
  const last = buffered.trim() ? parseNdjsonLine<T>(buffered) : null;
  if (last) onEvent(last);
}

/**
 * Runs an investigation and calls `onEvent` for each line as it arrives (the steps are the point:
 * a reader watches the analyst query the data).
 */
export function streamInvestigate(
  body: { team_id: number; comp?: string; question?: string },
  onEvent: (event: InvestigateEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  return readNdjsonStream<InvestigateEvent>('/ai/investigate', body, onEvent, signal);
}

/** One chat turn as a stream: each tool call arrives as a step, then the validated answer. */
export function streamChat(
  messages: ChatMessage[],
  context: ChatContext | undefined,
  persona: ChatPersona | undefined,
  focus: ChatFocus | undefined,
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  return readNdjsonStream<ChatStreamEvent>(
    '/ai/chat/stream',
    {
      messages,
      ...(context ? { context } : {}),
      ...(persona ? { persona } : {}),
      ...(focus ? { focus } : {}),
    },
    onEvent,
    signal,
  );
}
