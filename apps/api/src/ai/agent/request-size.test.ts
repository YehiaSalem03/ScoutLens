import { describe, expect, it } from 'vitest';
import { runChat, type ChatLlm } from './chat-loop';
import { runInvestigate } from './investigate-loop';
import type { AgentDeps } from './tools';

/** The char/4 estimate the ledger and ADR 0011 use for input tokens. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

interface Sample {
  question: string;
  context?: { view: string; id?: number };
  /** Estimated first-call tokens before the 2026-12-15 trim (every tool, the long brief). */
  before: number;
  /** Upper bound after the trim: today's figure plus a small margin. */
  max: number;
}

const SAMPLES: Record<string, Sample> = {
  home: {
    question: 'Who are the best young strikers in the league?',
    context: { view: 'home' },
    before: 3705,
    max: 2520,
  },
  player: {
    question: 'How does this player compare with similar strikers?',
    context: { view: 'player', id: 7 },
    before: 3709,
    // 2150 before explain_shot joined the player view's tools (about 25 tokens after trimming its schema), 2200 before top_actions and the VAEP metrics.
    max: 2270,
  },
  team: {
    question: 'Why did this team drop points after March?',
    context: { view: 'team', id: 901 },
    before: 3707,
    max: 2610,
  },
  compare: {
    question: 'Who is better at progressing the ball?',
    context: { view: 'compare', id: 7 },
    before: 3706,
    max: 2150,
  },
  match: {
    question: 'Which side created the better chances?',
    context: { view: 'match', id: 3 },
    before: 3706,
    max: 2020,
  },
  none: {
    question: 'What does field tilt mean and who is the best passer?',
    before: 3642,
    max: 2470,
  },
};

interface Captured {
  messages: unknown;
  tools?: Array<{ name: string }>;
}

/** Assembles the first request of a turn (brief, tool schemas, user turn) exactly as runChat sends it. */
async function firstCall(run: (llm: ChatLlm) => Promise<unknown>): Promise<Captured> {
  let captured: Captured | null = null;
  const llm = {
    availability: () => ({ available: true, reason: null, code: 'ok' }),
    complete: async (req: Captured) => {
      captured = req;
      throw new Error('stop after the first call');
    },
  } as unknown as ChatLlm;
  await run(llm).catch(() => undefined);
  if (!captured) throw new Error('no model call was made');
  return captured;
}

const sizeOf = (c: Captured): number =>
  estimateTokens(JSON.stringify({ messages: c.messages, tools: c.tools }));

async function chatCall(sample: Sample): Promise<Captured> {
  return firstCall((llm) =>
    runChat({
      llm,
      deps: {} as AgentDeps,
      names: [],
      messages: [{ role: 'user', content: sample.question }],
      ...(sample.context ? { context: sample.context } : {}),
    }),
  );
}

describe('first agent call size', () => {
  it.each(Object.entries(SAMPLES))(
    '%s view: at least 30% under the old estimate and under its pinned bound',
    async (_view, sample) => {
      const tokens = sizeOf(await chatCall(sample));
      expect(tokens).toBeLessThanOrEqual(Math.floor(sample.before * 0.7));
      expect(tokens).toBeLessThanOrEqual(sample.max);
    },
  );

  it.each(Object.entries(SAMPLES))('%s view: keeps the core tools and emit_chart', async (_v, s) => {
    const names = (await chatCall(s)).tools?.map((t) => t.name) ?? [];
    expect(names).toEqual(expect.arrayContaining(['define_term', 'get_card', 'search_players']));
    expect(names).toContain('emit_chart');
  });

  it('sends the match-by-match tools on the team page only', async () => {
    const team = (await chatCall(SAMPLES['team']!)).tools?.map((t) => t.name) ?? [];
    expect(team).toEqual(expect.arrayContaining(['team_summary', 'flag_series', 'query_matches']));
    for (const view of ['home', 'player', 'compare', 'match', 'none']) {
      const names = (await chatCall(SAMPLES[view]!)).tools?.map((t) => t.name) ?? [];
      expect(names).not.toContain('flag_series');
      expect(names).not.toContain('query_matches');
    }
  });

  it('an investigation gets the series tools without the player tools', async () => {
    const call = await firstCall((llm) =>
      runInvestigate({ llm, deps: {} as AgentDeps, names: [], teamId: 901 }),
    );
    const names = call.tools?.map((t) => t.name) ?? [];
    expect(names).toEqual(
      expect.arrayContaining(['flag_series', 'query_matches', 'team_summary', 'emit_chart']),
    );
    expect(names).not.toContain('find_similar');
  });
});
