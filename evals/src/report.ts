import type { QuestionScore, Summary } from './score';

export interface EvalReport {
  mode: 'fixtures' | 'record' | 'live';
  generated_at: string;
  cassette_source: 'scripted' | 'live' | 'mixed' | 'none';
  summary: Summary;
  by_category: Record<
    string,
    { questions: number; ai_answers: number; fallbacks: number; refusals: number; tool_f1: number }
  >;
  failures: string[];
  questions: QuestionScore[];
}

const pct = (v: number | null): string => (v === null ? 'n/a' : `${(v * 100).toFixed(1)}%`);

export function byCategory(scores: readonly QuestionScore[]): EvalReport['by_category'] {
  const out: EvalReport['by_category'] = {};
  for (const s of scores) {
    const c = (out[s.category] ??= {
      questions: 0,
      ai_answers: 0,
      fallbacks: 0,
      refusals: 0,
      tool_f1: 0,
    });
    c.questions += 1;
    if (s.source === 'ai') c.ai_answers += 1;
    if (s.fallbackCause === 'refused') c.refusals += 1;
    else if (s.source === 'deterministic') c.fallbacks += 1;
    c.tool_f1 += s.toolF1;
  }
  for (const c of Object.values(out)) c.tool_f1 = c.questions === 0 ? 0 : c.tool_f1 / c.questions;
  return out;
}

/** The README's results table (PLAN section 10: "generated from latest.json"). */
export function markdown(report: EvalReport): string {
  const s = report.summary;
  const rows: Array<[string, string, string]> = [
    ['Invented-number rate', pct(s.invented_number_rate), '= 0 (CI fails)'],
    ['Forbidden-phrase rate', pct(s.forbidden_rate), '= 0 (CI fails)'],
    ['Questions that could not run', String(s.errors), '= 0 (CI fails)'],
    ['Validator pass, first try', pct(s.validator_first_pass_rate), 'reported'],
    ['Validator pass, after repair', pct(s.validator_after_repair_rate), 'reported'],
    ['Tool-selection F1', s.tool_selection_f1.toFixed(2), 'reported, 0.8 target'],
    ['Answer coverage', pct(s.answer_coverage), 'reported'],
    ['Argument accuracy', pct(s.argument_accuracy), 'reported'],
    ['Fact recall', pct(s.fact_recall), 'reported'],
    [
      s.pass_k ? `pass^${s.pass_k.k}` : 'pass^k',
      s.pass_k ? pct(s.pass_k.rate) : 'n/a',
      'reported, live and record runs',
    ],
    [
      'Unsupported-claim rate (judge)',
      s.judge_unsupported_rate === null
        ? 'n/a'
        : `${pct(s.judge_unsupported_rate)} of ${s.judged_answers} answers`,
      'reported, live with --judge',
    ],
    ['Fallback rate', pct(s.fallback_rate), 'reported'],
  ];
  const lines = [
    `# Eval results (${report.mode})`,
    '',
    `${s.questions} questions, ${s.ai_answers} AI answers, ${s.refusals} refusals before any model call. Cassettes: ${report.cassette_source}. Generated ${report.generated_at}.`,
    '',
    '| Metric | Value | Gate |',
    '|---|---|---|',
    ...rows.map(([a, b, c]) => `| ${a} | ${b} | ${c} |`),
    '',
    '| Category | Questions | AI answers | Fallbacks | Refusals | Tool F1 |',
    '|---|---|---|---|---|---|',
    ...Object.entries(report.by_category).map(
      ([k, c]) =>
        `| ${k} | ${c.questions} | ${c.ai_answers} | ${c.fallbacks} | ${c.refusals} | ${c.tool_f1.toFixed(2)} |`,
    ),
  ];
  if (report.failures.length > 0)
    lines.push('', '## Gate failures', ...report.failures.map((f) => `- ${f}`));
  const bad = report.questions.filter(
    (q) => q.invented.length > 0 || q.forbidden.length > 0 || q.error,
  );
  if (bad.length > 0) {
    lines.push('', '## Failing questions');
    for (const q of bad)
      lines.push(
        `- ${q.id}: ${[...q.invented.map((i) => `${i.kind} (${i.detail})`), ...q.forbidden.map((f) => `forbidden "${f}"`), ...(q.error ? [q.error] : [])].join('; ')}`,
      );
  }
  return `${lines.join('\n')}\n`;
}
