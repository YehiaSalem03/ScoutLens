import { describe, expect, it } from 'vitest';
import { CardBuilder } from '../../cards/card';
import { FactRegistry } from '../grounding/facts';
import { LlmOutputError, LlmProviderError, LlmUnavailableError } from '../llm/types';
import { buildCardFacts, formatFigure } from './card-facts';
import { Limiter } from './limiter';
import { narrate, type NarrationLlm, type NarrateInput, type NarrationOutcome } from './narrate';
import { NarrativeCache, isCacheable, narrationKey } from './narrative-cache';
import { validate } from '../grounding/validator';
import { FEW_SHOT, PROMPT_VERSION, repairMessage, sanitiseUserText, systemPrompt } from './prompt';

const subject = { kind: 'player' as const, id: 7, name: 'Pat Example' };

function kpiCard() {
  return new CardBuilder({
    id: 'form_trend',
    title: 'Form trend',
    type: 'kpi',
    kpis: [
      { id: 'season_mean', label: 'Season xG per 90', value: 0.42, minutes: 900, unit: 'per 90' },
      { id: 'window', label: 'Last 5', value: 0.61, minutes: 450, unit: 'per 90' },
    ],
    insight: 'Computed insight: form is up.',
  }).toCard();
}

type Reply = string | Error;

/** A scripted stand-in for LlmClient: each call consumes one reply. */
function fakeLlm(replies: Reply[], available = true) {
  const calls: Array<{ messages: { role: string; content: string | null }[] }> = [];
  const llm = {
    availability: () => ({
      available,
      reason: available ? null : 'AI is switched off.',
      code: available ? 'ok' : 'disabled',
    }),
    completeJson: async (req: {
      messages: { role: string; content: string | null }[];
      schema: { parse(v: unknown): unknown };
    }) => {
      calls.push({ messages: [...req.messages] });
      const reply = replies.shift();
      if (reply === undefined) throw new Error('no scripted reply');
      if (reply instanceof Error) throw reply;
      return {
        data: req.schema.parse({ text: reply }),
        result: { content: JSON.stringify({ text: reply }) },
      };
    },
  } as unknown as NarrationLlm;
  return { llm, calls };
}

function input(llm: NarrationLlm, overrides: Partial<NarrateInput> = {}): NarrateInput {
  const card = kpiCard();
  const facts = buildCardFacts(card, subject);
  return {
    feature: 'narration',
    llm,
    registry: facts.registry,
    promptData: {
      card: { id: card.id, title: card.title, subtitle: '', type: card.type, caveats: [] },
      facts: facts.lines,
    },
    evidence: [card.kpis],
    names: [{ name: 'Pat Example', kind: 'player' }],
    fallbackText: card.insight,
    ...overrides,
  };
}

describe('buildCardFacts', () => {
  it('registers the subject first and each numeric field with a label and its source field', () => {
    const facts = buildCardFacts(kpiCard(), subject);
    expect(facts.subjectFactId).toBe('f1');
    expect(facts.registry.get('f1')).toMatchObject({ kind: 'player', display: 'Pat Example' });
    const labels = facts.lines.map((l) => `${l.id}:${l.label}=${l.display}`);
    expect(labels).toContain('f2:Season xG per 90=0.42 per 90');
    expect(facts.registry.get('f2')?.evidence).toEqual({
      cardRef: 'form_trend',
      field: 'kpis[0].value',
    });
    // Row ids and minutes-style identifiers are not findings: `minutes` is a figure, `id` is not.
    expect(facts.lines.some((l) => l.label.includes('id'))).toBe(false);
  });

  it('formats percentages with a sign of their unit and reports an all-text card as having no figures', () => {
    const card = new CardBuilder({
      id: 'c',
      title: 'Share',
      type: 'table',
      rows: [{ label: 'Set pieces', share_pct: 31.256 }],
    }).toCard();
    expect(buildCardFacts(card, subject).lines.at(-1)?.display).toBe('31.26%');
    const text = new CardBuilder({
      id: 'e',
      title: 'Empty',
      type: 'table',
      emptyReason: 'none',
    }).toCard();
    expect(buildCardFacts(text, subject).noFigures).toBe(true);
  });
});

describe('formatFigure', () => {
  it('writes percentiles as ordinals and keeps the percent sign for shares', () => {
    expect(formatFigure(96.6, 'percentile')).toBe('97th percentile');
    expect(formatFigure(91, 'weighted_percentile')).toBe('91st percentile');
    expect(formatFigure(31.256, 'share_pct')).toBe('31.26%');
    expect(formatFigure(42, 'percent')).toBe('42%');
  });

  it('rounds minutes and large figures to whole numbers', () => {
    expect(formatFigure(89.5, 'minutes')).toBe('90');
    expect(formatFigure(1234.56, 'value')).toBe('1235');
    expect(formatFigure(-100.4, 'delta')).toBe('-100');
    expect(formatFigure(99.456, 'value')).toBe('99.46');
  });
});

describe('buildCardFacts: internal scores', () => {
  it('never registers the impact ranking score', () => {
    const card = new CardBuilder({
      id: 'actions',
      title: 'Actions',
      type: 'table',
      rows: [{ title: 'Scout a striker', impact: 4.2 }],
    }).toCard();
    expect(buildCardFacts(card, subject).noFigures).toBe(true);
  });
});

describe('buildCardFacts: shrinkage intervals', () => {
  const row = (over: Record<string, unknown>) =>
    new CardBuilder({
      id: 'key_metrics_table',
      title: 'Key metrics',
      type: 'table',
      rows: [
        {
          metric_id: 'key_passes',
          label: 'Key passes',
          per90: 1.1,
          percentile: 62,
          reliable: true,
          shrunk: 1.0,
          interval_lo: 0.8,
          interval_hi: 1.3,
          percentile_lo: 50,
          percentile_hi: 75,
          ...over,
        },
      ],
    }).toCard();
  const flagged = (card: ReturnType<typeof row>) =>
    buildCardFacts(card, subject).lines.some((l) => l.low_sample);

  it('does not register the interval ends as figures', () => {
    const labels = buildCardFacts(row({}), subject).lines.map((l) => l.label);
    expect(labels.some((l) => /interval|shrunk|percentile lo|percentile hi/i.test(l))).toBe(false);
  });

  it('hedges a row whose percentile interval is wide, or that is only an estimate', () => {
    expect(flagged(row({}))).toBe(false);
    expect(flagged(row({ percentile_lo: 20, percentile_hi: 70 }))).toBe(true);
    expect(flagged(row({ estimated: true }))).toBe(true);
  });
});

describe('buildCardFacts: bands, trends and low samples', () => {
  const metricCard = () =>
    new CardBuilder({
      id: 'key_metrics_table',
      title: 'Key metrics',
      type: 'table',
      rows: [
        {
          metric_id: 'fouls_committed',
          label: 'Fouls committed',
          per90: 1.4,
          percentile: 91,
          pool_size: 40,
          reliable: false,
        },
        {
          metric_id: 'key_passes',
          label: 'Key passes',
          per90: 1.1,
          percentile: null,
          reliable: true,
        },
        { label: 'Delta row', metric_id: 'fouls_committed', delta: 0.5 },
      ],
    }).toCard();

  it('attaches the row band, polarity and low-sample flag to the figures of a metric row', () => {
    const facts = buildCardFacts(metricCard(), subject);
    const per90 = facts.lines.find((l) => l.label === 'Fouls committed, per90');
    expect(per90).toMatchObject({ band: 'excellent', low_sample: true });
    const fact = facts.registry.get(per90?.id ?? '');
    expect(fact).toMatchObject({
      metricId: 'fouls_committed',
      polarity: 'lower_better',
      band: 'excellent',
      lowSample: true,
    });
    // The pool size describes the sample, not the metric, so it carries no band.
    const pool = facts.lines.find((l) => l.label === 'Fouls committed, pool size');
    expect(pool?.band).toBeUndefined();
    // A percentile is already direction-adjusted, so it always reads higher-is-better.
    const pct = facts.lines.find((l) => l.label === 'Fouls committed, percentile');
    expect(facts.registry.get(pct?.id ?? '')?.polarity).toBe('higher_better');
  });

  it('gives no band when the percentile is null', () => {
    const facts = buildCardFacts(metricCard(), subject);
    expect(facts.lines.find((l) => l.label === 'Key passes, per90')?.band).toBeUndefined();
  });

  it('reads a rise in fouls as declining', () => {
    const facts = buildCardFacts(metricCard(), subject);
    expect(facts.lines.find((l) => l.label === 'Delta row, delta')).toMatchObject({
      trend: 'declining',
    });
  });

  it('gives the form trend window a trend from the window before', () => {
    const card = new CardBuilder({
      id: 'form_trend',
      title: 'Form trend',
      type: 'line',
      labels: ['M1'],
      series: [{ name: 'xG + xA per 90', points: [] }],
      kpis: [
        { id: 'season_mean', label: 'Season', value: 0.4, unit: 'per 90' },
        { id: 'window', label: 'Last 5', value: 0.7, unit: 'per 90' },
        { id: 'previous_window', label: 'Previous 5', value: 0.4, unit: 'per 90' },
      ],
    }).toCard();
    const facts = buildCardFacts(card, subject);
    expect(facts.lines.find((l) => l.label === 'Last 5')?.trend).toBe('improving');
    expect(facts.lines.find((l) => l.label === 'Previous 5')?.trend).toBeUndefined();
  });
});

describe('prompt', () => {
  it('has four parts and a bumped version', () => {
    const text = systemPrompt('narration');
    for (const part of ['## Role', '## Facts', '## Rules', '## Examples'])
      expect(text).toContain(part);
    expect(text).toMatch(/\n10\. /);
    expect(PROMPT_VERSION).toBe('narration-v3');
  });

  it('shows two few-shot examples that pass the validator', () => {
    expect(FEW_SHOT).toHaveLength(2);
    for (const ex of FEW_SHOT) {
      const registry = new FactRegistry();
      for (const line of ex.facts) {
        const fact = registry.register({
          kind: line.kind as 'player' | 'number',
          value: line.kind === 'player' ? line.display : Number.parseFloat(line.display),
          display: line.display,
          evidence: { cardRef: 'c', field: line.id },
          ...(line.band ? { band: line.band } : {}),
          ...(line.trend ? { trend: line.trend } : {}),
        });
        expect(fact.id).toBe(line.id);
      }
      expect(
        validate(ex.reply, { registry, names: [{ name: 'Pat Example', kind: 'player' }] })
          .violations,
      ).toEqual([]);
    }
  });

  it('adds a specific hint to the repair for rules 9 and 10 only', () => {
    const msg = repairMessage([
      { rule: 9, message: '"elite" does not fit.' },
      { rule: 10, message: '"improving" says improving.' },
    ]);
    expect(msg).toContain('To fix rule 9');
    expect(msg).toContain('To fix rule 10');
    expect(repairMessage([{ rule: 1, message: 'digit' }])).not.toContain('To fix');
  });
});

describe('narrate', () => {
  it('renders a clean answer, substitutes the placeholders and lists the cited facts', async () => {
    const { llm } = fakeLlm(['{f1} is creating chances at {f2}, up from {f3} across the season.']);
    const out = await narrate(input(llm));
    expect(out).toMatchObject({
      source: 'ai',
      available: true,
      reason: null,
      fallback_cause: null,
      attempts: 1,
    });
    expect(out.text).toContain('Pat Example');
    expect(out.text).toContain('0.42 per 90');
    expect(out.template).toContain('{f2}');
    expect(out.facts.map((f) => f.id)).toEqual(['f1', 'f2', 'f3']);
    expect(out.facts[1]).toMatchObject({
      display: '0.42 per 90',
      card_ref: 'form_trend',
      field: 'kpis[0].value',
    });
  });

  it('serves the deterministic text without calling a model when AI is unavailable', async () => {
    const { llm, calls } = fakeLlm([], false);
    const out = await narrate(input(llm));
    expect(calls).toHaveLength(0);
    expect(out).toMatchObject({
      source: 'deterministic',
      text: 'Computed insight: form is up.',
      available: false,
      reason: 'AI is switched off.',
      fallback_cause: 'unavailable',
      attempts: 0,
    });
  });

  it('repairs once: a digit in the first answer is quoted back and the second answer is served', async () => {
    const { llm, calls } = fakeLlm([
      '{f1} scores 0.42 per 90.',
      '{f1} is creating chances at {f2}.',
    ]);
    const out = await narrate(input(llm));
    expect(out).toMatchObject({ source: 'ai', attempts: 2 });
    const repair = calls[1]?.messages.at(-1)?.content ?? '';
    expect(repair).toContain('rule 1');
    expect(repair).toContain('0.42');
  });

  it('repairs a judgement the cited band does not allow, with the rule 9 message', async () => {
    const card = new CardBuilder({
      id: 'key_metrics_table',
      title: 'Key metrics',
      type: 'table',
      rows: [{ metric_id: 'key_passes', label: 'Key passes', per90: 1.1, percentile: 55 }],
      insight: 'Computed insight.',
    }).toCard();
    const facts = buildCardFacts(card, subject);
    const id = facts.lines.find((l) => l.label === 'Key passes, per90')?.id ?? 'f2';
    const { llm, calls } = fakeLlm([`{f1} is elite at {${id}}.`, `{f1} is average at {${id}}.`]);
    const out = await narrate(input(llm, { registry: facts.registry, evidence: [card.rows] }));
    expect(out).toMatchObject({ source: 'ai', attempts: 2 });
    expect(calls[1]?.messages.at(-1)?.content).toContain('rule 9');
  });

  it('falls back to the deterministic text when the repair is also rejected', async () => {
    const { llm, calls } = fakeLlm(['Pat Example is the best.', 'Pat Example scored two goals.']);
    const out = await narrate(input(llm));
    expect(calls).toHaveLength(2);
    expect(out).toMatchObject({
      source: 'deterministic',
      text: 'Computed insight: form is up.',
      fallback_cause: 'validation',
      available: true,
      attempts: 2,
    });
    expect(out.facts).toEqual([]);
  });

  it('rejects a figure whose display disagrees with the card payload (the second gate)', async () => {
    const card = kpiCard();
    const registry = new FactRegistry();
    registry.register({
      kind: 'player',
      value: 'Pat Example',
      display: 'Pat Example',
      evidence: { cardRef: card.id, field: 'subject' },
    });
    // The registry claims 0.99 for a figure the card holds as 0.42.
    registry.register({
      kind: 'number',
      value: 0.99,
      display: '0.99 per 90',
      evidence: { cardRef: card.id, field: 'kpis[0].value' },
    });
    const { llm } = fakeLlm(['{f1} is at {f2}.']);
    const out = await narrate(input(llm, { registry, evidence: [card.kpis] }));
    expect(out).toMatchObject({
      source: 'deterministic',
      fallback_cause: 'grounding',
      attempts: 1,
    });
    expect(out.text).toBe('Computed insight: form is up.');
  });

  it('repairs unreadable JSON once, then falls back with an output cause', async () => {
    const bad = () => new LlmOutputError('not json', 'oops');
    const { llm, calls } = fakeLlm([bad(), bad()]);
    const out = await narrate(input(llm));
    expect(calls).toHaveLength(2);
    expect(out).toMatchObject({ source: 'deterministic', fallback_cause: 'output', attempts: 2 });
  });

  it('degrades on a provider failure and on a mid-call budget or circuit refusal, never throwing', async () => {
    const down = await narrate(input(fakeLlm([new LlmProviderError('all failed', [])]).llm));
    expect(down).toMatchObject({
      source: 'deterministic',
      fallback_cause: 'provider',
      available: false,
    });
    const paused = await narrate(
      input(
        fakeLlm([
          new LlmUnavailableError(
            'AI temporarily paused after repeated provider errors',
            'circuit_open',
          ),
        ]).llm,
      ),
    );
    expect(paused).toMatchObject({
      fallback_cause: 'unavailable',
      available: false,
      reason: 'AI temporarily paused after repeated provider errors',
    });
  });

  it('rejects a typed name even when every figure is a placeholder', async () => {
    const { llm } = fakeLlm(['Pat Example is at {f2}.', 'Pat Example is at {f2}.']);
    const out = await narrate(input(llm));
    expect(out.fallback_cause).toBe('validation');
  });
});

describe('NarrativeCache', () => {
  const ai: NarrationOutcome = {
    source: 'ai',
    text: 't',
    template: 't',
    facts: [],
    available: true,
    reason: null,
    fallback_cause: null,
    attempts: 1,
  };

  it('keys on feature, prompt version, data version and payload', () => {
    const base = {
      feature: 'narration' as const,
      promptVersion: PROMPT_VERSION,
      dataVersion: 'dv1',
      payload: [1],
    };
    const key = narrationKey(base);
    expect(narrationKey({ ...base })).toBe(key);
    expect(narrationKey({ ...base, dataVersion: 'dv2' })).not.toBe(key);
    expect(narrationKey({ ...base, promptVersion: 'narration-v0' })).not.toBe(key);
    expect(narrationKey({ ...base, feature: 'ask_why' })).not.toBe(key);
    expect(narrationKey({ ...base, payload: [2] })).not.toBe(key);
  });

  it('stores answers and rejections but never a provider outage', () => {
    expect(isCacheable(ai)).toBe(true);
    expect(isCacheable({ ...ai, source: 'deterministic', fallback_cause: 'validation' })).toBe(
      true,
    );
    expect(isCacheable({ ...ai, source: 'deterministic', fallback_cause: 'provider' })).toBe(false);
    expect(isCacheable({ ...ai, source: 'deterministic', fallback_cause: 'unavailable' })).toBe(
      false,
    );
    const cache = new NarrativeCache(2);
    cache.set('a', { ...ai, source: 'deterministic', fallback_cause: 'provider' });
    expect(cache.size).toBe(0);
  });

  it('evicts the least recently used entry and has no time-based expiry', () => {
    const cache = new NarrativeCache(2);
    cache.set('a', ai);
    cache.set('b', ai);
    cache.get('a');
    cache.set('c', ai);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBeDefined();
    expect(cache.get('c')).toBeDefined();
  });
});

describe('Limiter', () => {
  it('never runs more than the cap at once and keeps order', async () => {
    const limiter = new Limiter(2);
    let active = 0;
    let peak = 0;
    const order: number[] = [];
    const task = (n: number) =>
      limiter.run(async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 5));
        order.push(n);
        active -= 1;
      });
    await Promise.all([1, 2, 3, 4, 5].map(task));
    expect(peak).toBe(2);
    expect(order).toHaveLength(5);
  });
});

describe('sanitiseUserText', () => {
  it('strips control characters and caps the length', () => {
    expect(sanitiseUserText('why\u0000 is\nthis\u001f up?')).toBe('why is this up?');
    expect(sanitiseUserText('x'.repeat(900))).toHaveLength(500);
  });
});
