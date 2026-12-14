/**
 * The Action contract: a recommendation with the figures that justify it.
 *
 * Design position: an action is derived data, never stored data. Two identities exist on
 * purpose. `fingerprint` names the RULE and its subject ("weak_position:team 12:CB"), so it is
 * stable across data versions and is what the user's disposition (dismissed, done) is stored
 * against. `evidence_hash` hashes the figures the rule saw when it fired, so a disposition can
 * be shown as "dismissed on older figures" once the numbers move, instead of silently hiding a
 * changed recommendation or resurrecting a settled one. Every evidence item names the card it
 * was read from so the UI can open that card ("See evidence").
 */
import { createHash } from 'node:crypto';
import { TUNABLES } from '@scoutlens/shared';
import { z } from 'zod';

/** Hex characters kept from the digest: 12 is 48 bits, ample to tell two evidence sets apart. */
const EVIDENCE_HASH_LENGTH = 12;

export const ACTION_RULES = [
  'weak_position',
  'strong_position',
  'finishing_regression',
  'finishing_shortfall',
  'points_above_expectation',
  'points_below_expectation',
  'set_piece_reliance',
] as const;
export type ActionRuleId = (typeof ACTION_RULES)[number];

/** `risk` needs attention, `opportunity` is a lever, `positive` is something to protect. */
export const ACTION_TONES = ['risk', 'opportunity', 'positive'] as const;
export type ActionTone = (typeof ACTION_TONES)[number];

export const EvidenceItemSchema = z.object({
  /** The card the figure was read from; a rule reads cards only. */
  card_id: z.string().min(1),
  label: z.string().min(1),
  value: z.union([z.number(), z.string()]).nullable(),
  unit: z.string(),
});
export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;

export const ActionSchema = z.object({
  fingerprint: z.string().min(1),
  evidence_hash: z.string().length(EVIDENCE_HASH_LENGTH),
  rule: z.enum(ACTION_RULES),
  tone: z.enum(ACTION_TONES),
  title: z.string().min(1),
  detail: z.string().min(1),
  /**
   * How much the action is worth, in the rule's own documented unit (see `rules.ts`). It orders
   * actions of the same tone; it is not comparable to anything outside this list.
   */
  impact: z.number().min(0),
  /** One deterministic sentence on why the action matters, built from the evidence figures. */
  why: z.string().min(1),
  /** What the finding means, in plain words with no jargon. */
  explain: z.string().min(1),
  /** What to look at next, in plain words. */
  next: z.string().min(1),
  /** At least `TUNABLES.actions.minEvidence` items, each from a different metric (distinct labels). */
  evidence: z
    .array(EvidenceItemSchema)
    .min(TUNABLES.actions.minEvidence.value)
    .refine(
      (items) => new Set(items.map((e) => e.label)).size >= TUNABLES.actions.minEvidence.value,
      {
        message: 'Evidence items must come from distinct metrics.',
      },
    ),
  /** A pre-filtered search to run for "scout N players"; NULL when the action has no next step. */
  cta: z.object({ kind: z.literal('search'), params: z.record(z.string(), z.string()) }).nullable(),
});
export type Action = z.infer<typeof ActionSchema>;

/** Hash of the figures the rule saw; order of `evidence` is part of the rule, so it is not sorted. */
export function evidenceHash(evidence: readonly EvidenceItem[]): string {
  const canonical = JSON.stringify(evidence.map((e) => [e.card_id, e.label, e.value, e.unit]));
  return createHash('sha256').update(canonical).digest('hex').slice(0, EVIDENCE_HASH_LENGTH);
}

/** Rule key plus subject, stable across data versions. */
export function actionFingerprint(
  rule: ActionRuleId,
  scope: { teamId: number; compSeason: string },
  subject?: string,
): string {
  return [rule, scope.teamId, scope.compSeason, subject].filter((p) => p !== undefined).join(':');
}
