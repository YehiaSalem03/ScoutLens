/**
 * Dashboard assembly with failure isolation.
 *
 * Design position: a dashboard that renders nothing because one query threw is
 * a worse outcome than a dashboard with one card missing and named. Each
 * builder runs in isolation; a throw (including the card contract being
 * broken, such as an empty card with no reason) puts the builder's id in
 * `failed_charts` and the rest of the page renders.
 *
 * Scope is declared, not detected. The reference implementation sniffed
 * builder signatures for a `period` argument; TypeScript has no runtime
 * signature introspection, so a builder is a descriptor
 * `{ id, scope: 'snapshot' | 'window', build }`. A `snapshot` descriptor is
 * never given the window and its card is forced to `snapshot`, so a filter
 * cannot be implied to apply where it did nothing. A `window` descriptor that
 * is not handed a window is reported `unfiltered`.
 */
import {
  CardSchema,
  DashboardSchema,
  type Card,
  type Dashboard,
  type MatchWindow,
} from '@scoutlens/shared';
import { CardBuilder } from './card';

export type BuilderScope = 'snapshot' | 'window';

export interface BuilderDescriptor<Ctx> {
  readonly id: string;
  readonly scope: BuilderScope;
  /** Receives the window only when the descriptor's scope is `window` and one was requested. */
  build(ctx: Ctx, window?: MatchWindow): CardBuilder | Card | Promise<CardBuilder | Card>;
}

export interface BuildDashboardOptions {
  readonly view?: string;
  readonly window?: MatchWindow | null;
  /** Called with the descriptor id and error when a builder fails; wire this to the logger. */
  readonly onFailure?: (id: string, error: unknown) => void;
}

export async function buildDashboard<Ctx>(
  descriptors: readonly BuilderDescriptor<Ctx>[],
  ctx: Ctx,
  options: BuildDashboardOptions = {},
): Promise<Dashboard> {
  const window = options.window ?? null;
  const charts: Card[] = [];
  const failed: string[] = [];

  for (const descriptor of descriptors) {
    try {
      const built = await descriptor.build(
        ctx,
        descriptor.scope === 'window' ? (window ?? undefined) : undefined,
      );
      charts.push(finalise(built, descriptor, window));
    } catch (error) {
      // One card must not take the page down; it is named instead.
      failed.push(descriptor.id);
      options.onFailure?.(descriptor.id, error);
    }
  }

  const scopes = [...new Set(charts.map((c) => c.period_scope))].sort();
  return DashboardSchema.parse({
    view: options.view ?? 'all',
    charts,
    failed_charts: failed,
    has_data: charts.some((c) => c.has_data),
    period: window ? window.toJSON() : null,
    // So the UI can say "3 of 7 cards respond to this window" rather than
    // letting a filter imply it changed everything on screen.
    period_applied_to: charts.filter((c) => c.period_scope === 'filtered').length,
    period_scopes: scopes,
  });
}

function finalise<Ctx>(
  built: CardBuilder | Card,
  descriptor: BuilderDescriptor<Ctx>,
  window: MatchWindow | null,
): Card {
  if (built instanceof CardBuilder) {
    if (descriptor.scope === 'snapshot') built.asSnapshot();
    else if (!window) built.unfiltered();
    return built.toCard();
  }
  // A pre-built card: validate it, then hold it to the declared scope.
  const card = CardSchema.parse(built);
  if (descriptor.scope === 'snapshot') return { ...card, period_scope: 'snapshot', period: null };
  return card;
}
