/**
 * Placeholder rendering plus the second grounding gate.
 *
 * Design position: validation says the prose is shaped correctly; rendering
 * substitutes each `{fN}` with the fact's display; then the rendered text is
 * checked against the evidence the model was actually shown (PLAN D9). The
 * gate's evidence is the card or tool payload, deliberately NOT the registry's
 * own display strings: a display that disagrees with its source payload is
 * exactly the bug this gate exists to catch, and checking displays against
 * themselves would pass it.
 */
import type { Corpus } from './corpus';
import type { FactRegistry } from './facts';

export class UnknownFactError extends Error {
  constructor(readonly factId: string) {
    super(`Placeholder {${factId}} is not in the fact registry`);
    this.name = 'UnknownFactError';
  }
}

/** Substitutes every `{fN}` with the fact's display. Throws on an unknown id (validate first). */
export function render(text: string, registry: FactRegistry): string {
  return text.replace(/\{([^{}\s]+)\}/g, (_match, id: string) => {
    const fact = registry.get(id);
    if (!fact) throw new UnknownFactError(id);
    return fact.display;
  });
}

export interface RenderResult {
  /** True when the rendered text introduces no numeral the evidence does not support. */
  readonly ok: boolean;
  readonly text: string;
  /** Numerals the evidence does not support; what to log on rejection. */
  readonly introduced: readonly string[];
}

/** Renders, then runs the Corpus check against `evidence` (what the model was shown). */
export function renderGrounded(
  text: string,
  registry: FactRegistry,
  evidence: Corpus,
): RenderResult {
  const rendered = render(text, registry);
  const introduced = [...evidence.introduced(rendered)];
  return { ok: introduced.length === 0, text: rendered, introduced };
}
