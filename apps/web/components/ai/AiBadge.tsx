import { strings } from '@/lib/strings';

export type AiBadgeKind = 'ai' | 'evidenced' | 'computed' | 'general';

/**
 * Says who wrote the text beside it: `AI`, `AI · evidenced` (it cited an evidence-pack cause) or
 * `Computed` (no model involved). `hint` overrides the tooltip, e.g. with the reason AI is off.
 */
export function AiBadge({ kind, hint }: { kind: AiBadgeKind; hint?: string }) {
  const label =
    kind === 'ai'
      ? strings.ai.badgeAi
      : kind === 'evidenced'
        ? strings.ai.badgeEvidenced
        : kind === 'general'
          ? strings.ai.badgeGeneral
          : strings.ai.badgeComputed;
  const title =
    hint ?? (kind === 'computed' ? strings.ai.badgeComputedHint : strings.ai.badgeAiHint);
  const tone = kind === 'computed' ? 'border-line text-chalk-2' : 'border-chalk-2 text-chalk-2';
  return (
    <span
      title={title}
      data-testid="ai-badge"
      data-kind={kind}
      className={`inline-block rounded-full border px-2 py-0.5 text-sm font-medium ${tone}`}
    >
      {label}
    </span>
  );
}
