/**
 * Per-turn fact registry: every figure or name a model may mention is
 * registered here first and referenced as `{fN}`.
 *
 * Design position: names are facts too, so the model never types one. Ids are
 * sequential within a registry and meaningless outside it; a placeholder
 * copied from another turn must fail validation (rule 3) rather than resolve
 * to a stranger's figure. Registering the same fact twice returns the same id,
 * so a prompt does not bloat when a card repeats a value.
 */
import { FactSchema, type Fact, type FactKind } from '@scoutlens/shared';

export type FactInput = Omit<Fact, 'id'>;

export class FactRegistry {
  private readonly byId = new Map<string, Fact>();
  private readonly byKey = new Map<string, Fact>();

  /** Validates and registers a fact, returning the existing one when an identical fact is already present. */
  register(input: FactInput): Fact {
    const key = JSON.stringify([
      input.kind,
      input.value,
      input.display,
      input.unit ?? null,
      input.entityId ?? null,
      input.evidence.cardRef ?? null,
      input.evidence.toolHandle ?? null,
      input.evidence.field,
    ]);
    const existing = this.byKey.get(key);
    if (existing) return existing;
    const fact = FactSchema.parse({ ...input, id: `f${this.byId.size + 1}` });
    this.byId.set(fact.id, fact);
    this.byKey.set(key, fact);
    return fact;
  }

  get(id: string): Fact | undefined {
    return this.byId.get(id);
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }

  kindOf(id: string): FactKind | undefined {
    return this.byId.get(id)?.kind;
  }

  all(): Fact[] {
    return [...this.byId.values()];
  }

  ofKind(kind: FactKind): Fact[] {
    return this.all().filter((f) => f.kind === kind);
  }

  get size(): number {
    return this.byId.size;
  }
}
