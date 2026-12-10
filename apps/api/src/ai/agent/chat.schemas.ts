import { CardSchema, TUNABLES } from '@scoutlens/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { personaSchema } from './personas';

const MAX_USER_CHARS = TUNABLES.ai.userInputMaxChars.value;
/** Our own earlier answers come back as history; they may be longer than a question. */
const MAX_ASSISTANT_CHARS = 1_500;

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
          'report',
        ]),
        id: z.number().int().positive().optional().describe('Player or team id of the page.'),
        comp: z.string().min(1).max(40).optional(),
      })
      .optional()
      .describe('The page the drawer is open on, so "this player" can be resolved.'),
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
    .describe('Cards the agent chose to show, built by the server from tool results.'),
  rounds: z.number().int().describe('Model calls made for this turn.'),
  follow_ups: z
    .array(z.string())
    .optional()
    .describe(
      'Up to three questions about the players and teams the answer cited, built from templates; send one as the next user message.',
    ),
});
export class ChatResponseDto extends createZodDto(chatResponseSchema) {}
export type ChatResponse = z.infer<typeof chatResponseSchema>;
