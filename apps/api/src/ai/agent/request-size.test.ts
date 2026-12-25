import { describe, expect, it } from 'vitest';
import { CHAT_LIMITS } from '../limits';
import { runChat, type ChatLlm } from './chat-loop';
import { figure } from './data/figures';
import { runInvestigate } from './investigate-loop';
import type { AgentDeps } from './tools';

/** The char/4 estimate the ledger and ADR 0011 use for input tokens. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Groq's Qwen takes 7,000 input tokens a minute, the tightest limit a call can meet. */
const QWEN_PER_MINUTE = 7_000;

interface Captured {
  role: string;
  messages: unknown;
  tools?: Array<{ name: string }>;
}

const sizeOf = (c: Captured): number =>
  estimateTokens(JSON.stringify({ messages: c.messages, tools: c.tools }));

const reply = (content: string | null, calls: string[] = []) => ({
  content,
  toolCalls: calls.map((name, i) => ({ id: `c${i}`, name: 'player_report', arguments: name })),
  usage: null,
  finishReason: 'stop',
});

/** Runs a turn against scripted replies and keeps every request, stopping after the last one. */
async function requests(
  replies: Array<ReturnType<typeof reply>>,
  run: (llm: ChatLlm) => Promise<unknown>,
): Promise<Captured[]> {
  const captured: Captured[] = [];
  const llm = {
    availability: () => ({ available: true, reason: null, code: 'ok' }),
    complete: async (req: Captured) => {
      captured.push({ ...req, messages: structuredClone(req.messages) });
      const next = replies.shift();
      if (!next) throw new Error('stop after the scripted calls');
      return next;
    },
  } as unknown as ChatLlm;
  await run(llm).catch(() => undefined);
  return captured;
}

/** A report far longer than a real one, so the writer's evidence cap is what limits it. */
const deps = {
  data: {
    playerReport: async () => ({
      title: 'Report on Alex Example',
      data: {
        metric_groups: Array.from({ length: 80 }, (_, i) => ({
          value: figure(i, `Alex Example measure number ${i} per 90`, 'per 90', { percentile: i }),
        })),
      },
      entities: [{ kind: 'player', id: 7, name: 'Alex Example' }],
      caveats: [],
    }),
  },
} as unknown as AgentDeps;

const turn = (llm: ChatLlm, view = 'home') =>
  runChat({
    llm,
    deps,
    names: [],
    messages: [
      { role: 'user', content: 'x'.repeat(500) },
      { role: 'assistant', content: 'y'.repeat(1_200) },
      { role: 'user', content: 'x'.repeat(500) },
      { role: 'assistant', content: 'y'.repeat(1_200) },
      { role: 'user', content: 'How is Alex Example playing?' },
    ],
    context: { view },
    persona: 'scouting',
  });

describe('request sizes', () => {
  it.each(['home', 'player', 'team', 'compare', 'replay'])(
    'a lookup call on the %s page leaves room for results',
    async (view) => {
      const [first] = await requests([], (llm) => turn(llm, view));
      expect(sizeOf(first as Captured)).toBeLessThanOrEqual(4_800);
    },
  );

  it("keeps the writer's request under Qwen's per-minute input limit, however much was found", async () => {
    const calls = Array<string>(CHAT_LIMITS.toolCallsPerRound.value).fill('{"name":"Alex"}');
    const sent = await requests([reply(null, calls), reply(null, calls), reply('DONE')], (llm) =>
      turn(llm),
    );
    const writer = sent.at(-1) as Captured;
    expect(writer.role).toBe('write');
    expect(writer.tools).toBeUndefined();
    expect(sizeOf(writer)).toBeLessThan(QWEN_PER_MINUTE);
  });

  it('an investigation gets the series tools without the player tools', async () => {
    const [first] = await requests([], (llm) =>
      runInvestigate({ llm, deps, names: [], teamId: 901 }),
    );
    const names = first?.tools?.map((t) => t.name) ?? [];
    expect(names).toEqual(
      expect.arrayContaining(['flag_series', 'query_matches', 'team_report', 'find_matches']),
    );
    expect(names).not.toContain('rank_players');
    expect(names).not.toContain('player_report');
  });
});
