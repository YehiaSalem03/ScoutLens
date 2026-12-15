/**
 * Per-turn state of the chat agent: the fact registry, the tool-result handles and the cards the
 * model asked to show.
 *
 * Design position: one `AgentState` lives for exactly one chat turn and is never shared. Fact ids
 * are sequential within its registry, so a placeholder copied from an earlier turn (or from a
 * stranger's conversation) fails validator rule 3 instead of resolving to someone else's figure.
 * Handles (`q1`, `q2`, ...) are how the model refers to a result without ever re-typing its data:
 * `emit_chart` takes a handle and rebuilds the chart from what the server stored.
 */
import type { Card } from '@scoutlens/shared';
import { FactRegistry } from '../grounding/facts';
import type { FactLine } from '../narration/card-facts';

export interface ToolEntity {
  kind: 'player' | 'team' | 'competition';
  id: number;
  name: string;
  /** Position group and role label only. Never a figure: a digit here is one the model may not type. */
  descriptor?: string;
}

/** What a data tool returns before the framework turns it into facts. */
export interface ToolOutcome {
  /** One-line title shown in the tool trace. */
  title: string;
  /** Deterministic sentence for the template fallback ("tool results summarised"); may hold digits. */
  summary: string;
  entities: ToolEntity[];
  /** Cards built by the server from the tool's data; the only things `emit_chart` can draw. */
  cards: Card[];
  /**
   * Glossary definitions the answer may cite as one placeholder each (define_term). The text is
   * ScoutLens's own wording, so its digits ("0.3 xG") are evidence, not invented figures.
   */
  definitions?: Array<{ key: string; term: string; text: string }>;
  /** Cards whose figures become placeholders; defaults to every narratable card. */
  figureCardIds?: string[];
  caveats: string[];
}

export interface StoredResult {
  handle: string;
  tool: string;
  outcome: ToolOutcome;
  lines: FactLine[];
  /** Raw payloads the Corpus gate treats as evidence (what the model was shown). */
  evidence: unknown[];
}

/** One row of the tool trace the UI shows; no data, only what was called and how it went. */
export interface ToolTrace {
  tool: string;
  handle: string | null;
  ok: boolean;
  /** Title on success, the (user-safe) error message on failure. */
  note: string;
}

export class AgentState {
  readonly registry = new FactRegistry();
  readonly results = new Map<string, StoredResult>();
  readonly trace: ToolTrace[] = [];
  readonly emitted: Card[] = [];
  private counter = 0;

  /** True once any data tool has returned. `emit_chart` refuses before that. */
  get queried(): boolean {
    return this.results.size > 0;
  }

  nextHandle(): string {
    this.counter += 1;
    return `q${this.counter}`;
  }

  evidence(): unknown[] {
    return [...this.results.values()].flatMap((r) => r.evidence);
  }
}
