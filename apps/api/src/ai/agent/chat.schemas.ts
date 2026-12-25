import { CardSchema, TUNABLES } from '@scoutlens/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { personaSchema } from './personas';

const MAX_USER_CHARS = TUNABLES.ai.userInputMaxChars.value;
/** Our own earlier answers come back as history; they may be longer than a question. */
const MAX_ASSISTANT_CHARS = 1_500;

/** A card the user asked about ("Ask Scout Desk about this"); the client resends it on every turn. */
export const chatFocusSchema = z.object({
  card_id: z
    .string()
    .regex(/^[a-z0-9_.:-]{1,60}$/i)
    .describe('The card id, as the dashboards and replay panels use it.'),
  title: z.string().trim().min(1).max(80).describe('The card title the user sees.'),
  scope: z.object({
    view: z.enum([
      'home',
      'player',
      'team',
      'compare',
      'similar',
      'shortlist',
      'squad_lab',
      'replay',
      'match',
      'report',
    ]),
    id: z.number().int().positive().optional(),
    ids: z.array(z.number().int().positive()).max(3).optional(),
    comp: z.string().min(1).max(40).optional(),
    window: z.enum(['last_5', 'last_10', 'season']).optional(),
  }),
});
export type ChatFocus = z.infer<typeof chatFocusSchema>;

export const chatRequestSchema = z
  .object({
    messages: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          content: z.string().min(1).max(MAX_ASSISTANT_CHARS),
        }),
      )
      .min(1)
      .max(TUNABLES.ai.agentMaxTurns.value)
      .describe(
        'The conversation so far, oldest first, at most 6 messages. The client resends it; the server keeps no chat.',
      ),
    context: z
      .object({
        view: z.enum([
          'home',
          'player',
          'team',
          'compare',
          'similar',
          'shortlist',
          'squad_lab',
          'replay',
          'match',
          'report',
        ]),
        id: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('Player or team id of the page; the match id on a replay or match page.'),
        ids: z
          .array(z.number().int().positive())
          .max(3)
          .optional()
          .describe('The players on the compare page, so "these players" can be resolved.'),
        comp: z.string().min(1).max(40).optional(),
      })
      .optional()
      .describe('The page the drawer is open on, so "this player" can be resolved.'),
    focus: chatFocusSchema
      .optional()
      .describe(
        'The card the user is asking about. Resend it on every turn so follow-ups keep the card in view.',
      ),
    persona: personaSchema
      .optional()
      .describe(
        'The framing the user chose: scouting, opposition, match or season. Changes the brief, never the grounding rules.',
      ),
  })
  .refine((v) => v.messages.at(-1)?.role === 'user', {
    message: 'The last message must be from the user.',
    path: ['messages'],
  })
  .refine((v) => (v.messages.at(-1)?.content.length ?? 0) <= MAX_USER_CHARS, {
    message: `A question is at most ${MAX_USER_CHARS} characters.`,
    path: ['messages'],
  });
export class ChatRequestDto extends createZodDto(chatRequestSchema) {}

const factSchema = z.object({
  id: z.string(),
  kind: z.string(),
  display: z.string(),
  card_ref: z.string().nullable(),
  field: z.string().describe('Which tool result, card and field the figure was read from.'),
  entity_id: z.string().optional().describe('The player or team a name stands for.'),
});

const blockSchema = z.object({
  type: z.enum(['verdict', 'point', 'caution', 'next', 'para']),
  template: z.string().describe('The line, with `{fN}` placeholders from `facts`.'),
});

const toolTraceSchema = z.object({
  tool: z.string(),
  handle: z
    .string()
    .nullable()
    .describe('Result handle (q1, q2, ...) when the call returned data.'),
  ok: z.boolean(),
  note: z.string().describe('What the call returned, or the error the model was shown.'),
});

export const chatResponseSchema = z.object({
  insight_source: z.enum(['deterministic', 'ai']),
  insight_basis: z.string(),
  /** Display text with figures substituted. */
  text: z.string(),
  /** Text with `{fN}` placeholders intact (AI answers); render each cited fact as an evidence link. */
  template: z.string(),
  facts: z.array(factSchema),
  blocks: z
    .array(blockSchema)
    .optional()
    .describe('The answer line by line, for data answers a model wrote.'),
  caveats: z.array(z.string()),
  /** False when AI could not run; `text` is then a computed summary or a notice. */
  available: z.boolean(),
  reason: z.string().nullable(),
  evidenced: z
    .boolean()
    .describe('True when an AI answer cites at least one tool-result figure or name.'),
  tools_used: z.array(toolTraceSchema),
  cards: z
    .array(CardSchema)
    .describe('Tables and cards the server built from the tool results, chosen by rule.'),
  rounds: z.number().int().describe('Model calls made for this turn.'),
  kind: z
    .enum(['data', 'glossary', 'general'])
    .describe(
      'data: built from tool results. glossary: a ScoutLens term defined from the glossary. general: general football knowledge, not from the data (the web labels it so).',
    ),
  saved: z
    .boolean()
    .optional()
    .describe('True when this is a checked answer from an earlier time: no model was called.'),
  follow_ups: z
    .array(z.string())
    .optional()
    .describe(
      'Up to three next questions (one from the writer, checked, the rest built from templates); send one as the next user message.',
    ),
});
export class ChatResponseDto extends createZodDto(chatResponseSchema) {}
export type ChatResponse = z.infer<typeof chatResponseSchema>;

/**
 * One line of POST /ai/chat/stream's NDJSON response: `start`, then a `step` per tool call as it
 * happens and `writing` once the answer is being written (again after a second round of lookups),
 * then exactly one `answer` or `error`. Only progress streams; the model's text never does,
 * because it is not safe to show until the grounding gates have passed. `answer.response` has the
 * same shape as POST /ai/chat's body.
 */
export const chatEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start') }),
  z.object({
    type: z.literal('step'),
    n: z.number().int(),
    tool: z.string(),
    handle: z.string().nullable(),
    ok: z.boolean(),
    note: z.string(),
  }),
  z.object({ type: z.literal('writing') }),
  z.object({ type: z.literal('answer'), response: z.unknown() }),
  z.object({ type: z.literal('error'), message: z.string() }),
]);
export type ChatEvent = z.infer<typeof chatEventSchema>;
