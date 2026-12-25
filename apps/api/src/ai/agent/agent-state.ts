/**
 * Per-turn state of the chat agent: the fact registry and the results of the tools run so far.
 *
 * Design position: one `AgentState` lives for exactly one chat turn and is never shared. Fact ids
 * are sequential within its registry, so a citation copied from an earlier turn (or from a
 * stranger's conversation) fails the check instead of resolving to someone else's figure. Results
 * are kept as rows; they are numbered as facts when a model is shown them.
 */
import type { Card } from '@scoutlens/shared';
import { FactRegistry } from '../grounding/facts';
import type { ToolResult } from './results';

export interface ToolEntity {
  kind: 'player' | 'team' | 'competition';
  id: number;
  name: string;
  /** Position group and role label only. Never a figure. */
  descriptor?: string;
}

/** What a card tool returns; its figures are read off the cards. */
export interface ToolOutcome {
  /** One-line title shown in the tool trace. */
  title: string;
  /** Deterministic sentence for the computed summary; may hold digits. */
  summary: string;
  entities: ToolEntity[];
  /** Cards built by the server from the tool's data; the answer may carry them. */
  cards: Card[];
  /** Glossary definitions (define_term): ScoutLens's own wording, shown as written. */
  definitions?: Array<{ key: string; term: string; text: string }>;
  /** Cards whose figures the model may cite; defaults to every narratable card. */
  figureCardIds?: string[];
  caveats: string[];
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
  readonly results = new Map<string, ToolResult>();
  readonly trace: ToolTrace[] = [];
  private counter = 0;

  /** True once any tool has returned. */
  get queried(): boolean {
    return this.results.size > 0;
  }

  nextHandle(): string {
    this.counter += 1;
    return `q${this.counter}`;
  }

  all(): ToolResult[] {
    return [...this.results.values()];
  }

  /** Every player and team the results name, each once. */
  entities(): ToolEntity[] {
    const seen = new Map<string, ToolEntity>();
    for (const r of this.results.values())
      for (const e of r.entities) seen.set(`${e.kind}:${e.id}`, e);
    return [...seen.values()];
  }
}
