/**
 * Card builder: the one way analytics code constructs a card.
 *
 * Design position: builders fill in what they know and `toCard()` computes the
 * rest (`has_data`) and validates the result against the shared zod schema. A
 * builder that produces no data and no `empty_reason` therefore throws, and
 * `buildDashboard` names it in `failed_charts`. That is the enforcement of
 * "nothing is silently empty": it cannot be forgotten, only fixed.
 */
import { CardSchema, type Card, type ChartType, type MatchWindow } from '@scoutlens/shared';

export interface CardInit {
  id: string;
  title: string;
  type: ChartType;
  subtitle?: string;
  labels?: string[];
  series?: Record<string, unknown>[];
  kpis?: Record<string, unknown>[];
  rows?: Record<string, unknown>[];
  insight?: string;
  /** Why the card is empty, when it is. Never leave a blank card unexplained. */
  emptyReason?: string | null;
  caveats?: string[];
  meta?: Record<string, unknown>;
}

export class CardBuilder {
  readonly id: string;
  title: string;
  type: ChartType;
  subtitle: string;
  labels: string[];
  series: Record<string, unknown>[];
  kpis: Record<string, unknown>[];
  rows: Record<string, unknown>[];
  insight: string;
  emptyReason: string | null;
  caveats: string[];
  meta: Record<string, unknown>;
  /** Snapshot until `applied()` says otherwise, so an untaught card never claims a filter was applied. */
  private scope: Card['period_scope'] = 'snapshot';
  private period: Card['period'] = null;

  constructor(init: CardInit) {
    this.id = init.id;
    this.title = init.title;
    this.type = init.type;
    this.subtitle = init.subtitle ?? '';
    this.labels = init.labels ?? [];
    this.series = init.series ?? [];
    this.kpis = init.kpis ?? [];
    this.rows = init.rows ?? [];
    this.insight = init.insight ?? '';
    this.emptyReason = init.emptyReason ?? null;
    this.caveats = init.caveats ?? [];
    this.meta = init.meta ?? {};
  }

  get hasData(): boolean {
    return this.series.length + this.kpis.length + this.rows.length > 0;
  }

  /** Records a limit on the figures, ignoring empty input. Returns this. */
  note(caveat: string | null | undefined): this {
    if (caveat) this.caveats.push(caveat);
    return this;
  }

  /** Records that `window` was applied to this card. Returns this. */
  applied(window: MatchWindow): this {
    this.scope = 'filtered';
    this.period = window.toJSON();
    return this;
  }

  /** Marks the card as having a window dimension the request did not apply (`unfiltered`). */
  unfiltered(): this {
    this.scope = 'unfiltered';
    this.period = null;
    return this;
  }

  /** Forces the snapshot scope; used by `buildDashboard` for descriptors that declare `snapshot`. */
  asSnapshot(): this {
    this.scope = 'snapshot';
    this.period = null;
    return this;
  }

  /** Validates and returns the envelope. Throws when it breaks the card contract. */
  toCard(): Card {
    return CardSchema.parse({
      id: this.id,
      title: this.title,
      type: this.type,
      subtitle: this.subtitle,
      labels: this.labels,
      series: this.series,
      kpis: this.kpis,
      rows: this.rows,
      insight: this.insight,
      // Always stated: "deterministic" means computed, and is not the same as unknown.
      insight_source: 'deterministic',
      insight_basis: '',
      suggested_questions: [],
      has_data: this.hasData,
      empty_reason: this.emptyReason,
      caveats: this.caveats,
      meta: this.meta,
      period_scope: this.scope,
      period: this.period,
    });
  }
}
