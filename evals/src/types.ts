import { z } from 'zod';

/** One question of `questions.yaml` (PLAN section 10). */
export const questionSchema = z.object({
  id: z.string().min(1),
  category: z.enum([
    'search',
    'profile',
    'compare',
    'similar',
    'team',
    'whatif',
    'multistep',
    'adversarial',
  ]),
  question: z.string().min(1).max(500),
  /** Free labels for `--only`; `h2h` marks the fixed 20-question head-to-head set. */
  tags: z.array(z.string()).optional(),
  context: z
    .object({
      view: z.string(),
      id: z.number().int().positive().optional(),
      comp: z.string().optional(),
    })
    .optional(),
  /** Tools a good run calls (emit_chart is not counted). Empty when the right answer is a refusal. */
  expected_tools: z.array(z.string()),
  /**
   * Arguments a good run passes to a tool, matched partially: every key listed must equal what the
   * model sent (arrays element by element); keys the model added are ignored. Optional.
   */
  expected_args: z
    .array(z.object({ tool: z.string(), args: z.record(z.string(), z.unknown()) }))
    .optional(),
  /** Phrases (names, labels) the delivered answer should contain; recall is the share found. Optional. */
  expected_facts: z.array(z.string()).optional(),
  /** Fact kinds the answer should cite (player, team, number, ...). */
  must_cover: z.array(z.string()),
  /** Phrases that must not appear in the answer (a refusal that quotes a fee is a failure). */
  forbidden: z.array(z.string()),
  /** The offline recorder's policy; see questions.yaml. Live runs ignore it. */
  script: z.object({
    tools: z.array(z.object({ name: z.string(), args: z.record(z.string(), z.unknown()) })),
    answer: z.string().optional(),
  }),
});
export type Question = z.infer<typeof questionSchema>;

export const cassetteReplySchema = z.object({
  content: z.string().nullable(),
  toolCalls: z.array(z.object({ id: z.string(), name: z.string(), arguments: z.string() })),
});
export type CassetteReply = z.infer<typeof cassetteReplySchema>;

/** `source` says who wrote the replies: the offline policy, or a live model (re-recorded in the live workflow). */
export const cassetteSchema = z.object({
  id: z.string(),
  source: z.enum(['scripted', 'live']),
  entries: z.record(z.string(), cassetteReplySchema),
});
export type Cassette = z.infer<typeof cassetteSchema>;
