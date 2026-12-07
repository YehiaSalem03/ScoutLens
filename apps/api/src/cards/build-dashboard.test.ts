import { describe, expect, it, vi } from 'vitest';
import { MatchWindow } from '@scoutlens/shared';
import { CardBuilder } from './card';
import { buildDashboard, type BuilderDescriptor } from './build-dashboard';

const ok = (id: string): CardBuilder =>
  new CardBuilder({ id, title: id, type: 'kpi', kpis: [{ v: 1 }] });

type Ctx = { player: string };
const ctx: Ctx = { player: 'p1' };

describe('buildDashboard: isolation', () => {
  it('names a throwing builder in failed_charts and still renders the rest', async () => {
    const onFailure = vi.fn();
    const descriptors: BuilderDescriptor<Ctx>[] = [
      { id: 'radar', scope: 'snapshot', build: () => ok('radar') },
      {
        id: 'form_trend',
        scope: 'window',
        build: () => {
          throw new Error('query failed');
        },
      },
      { id: 'highlights', scope: 'snapshot', build: async () => ok('highlights') },
    ];
    const dash = await buildDashboard(descriptors, ctx, { onFailure });
    expect(dash.failed_charts).toEqual(['form_trend']);
    expect(dash.charts.map((c) => c.id)).toEqual(['radar', 'highlights']);
    expect(dash.has_data).toBe(true);
    expect(onFailure).toHaveBeenCalledWith('form_trend', expect.any(Error));
  });

  it('treats an empty card with no reason as a failure rather than shipping a blank card', async () => {
    const dash = await buildDashboard<Ctx>(
      [
        {
          id: 'blank',
          scope: 'snapshot',
          build: () => new CardBuilder({ id: 'blank', title: 'b', type: 'bar' }),
        },
      ],
      ctx,
    );
    expect(dash.failed_charts).toEqual(['blank']);
    expect(dash.charts).toEqual([]);
    expect(dash.has_data).toBe(false);
  });

  it('keeps an empty card that states its reason, and reports has_data false', async () => {
    const dash = await buildDashboard<Ctx>(
      [
        {
          id: 'e',
          scope: 'snapshot',
          build: () =>
            new CardBuilder({ id: 'e', title: 'e', type: 'bar', emptyReason: 'No data.' }),
        },
      ],
      ctx,
    );
    expect(dash.failed_charts).toEqual([]);
    expect(dash.charts[0]?.empty_reason).toBe('No data.');
    expect(dash.has_data).toBe(false);
  });

  it('survives a rejected promise', async () => {
    const dash = await buildDashboard<Ctx>(
      [{ id: 'async', scope: 'snapshot', build: () => Promise.reject(new Error('boom')) }],
      ctx,
    );
    expect(dash.failed_charts).toEqual(['async']);
  });
});

describe('buildDashboard: period scope', () => {
  const window = MatchWindow.resolve('last_5', 12);
  const descriptors: BuilderDescriptor<Ctx>[] = [
    { id: 'radar', scope: 'snapshot', build: () => ok('radar') },
    { id: 'form', scope: 'window', build: (_c, w) => (w ? ok('form').applied(w) : ok('form')) },
    { id: 'shots', scope: 'window', build: (_c, w) => (w ? ok('shots').applied(w) : ok('shots')) },
  ];

  it('counts the cards a window applied to and reports the window', async () => {
    const dash = await buildDashboard(descriptors, ctx, { window });
    expect(dash.period_applied_to).toBe(2);
    expect(dash.period).toMatchObject({ preset: 'last_5', matches: 5 });
    expect(dash.period_scopes).toEqual(['filtered', 'snapshot']);
  });

  it('does not hand a snapshot builder the window', async () => {
    const seen: unknown[] = [];
    await buildDashboard<Ctx>(
      [
        {
          id: 'radar',
          scope: 'snapshot',
          build: (_c, w) => {
            seen.push(w);
            return ok('radar');
          },
        },
      ],
      ctx,
      { window },
    );
    expect(seen).toEqual([undefined]);
  });

  it('forces a snapshot descriptor to stay a snapshot even if its card claims a window', async () => {
    const dash = await buildDashboard<Ctx>(
      [{ id: 'radar', scope: 'snapshot', build: () => ok('radar').applied(window) }],
      ctx,
      { window },
    );
    expect(dash.charts[0]).toMatchObject({ period_scope: 'snapshot', period: null });
    expect(dash.period_applied_to).toBe(0);
  });

  it('reports a window card as unfiltered when no window was requested', async () => {
    const dash = await buildDashboard(descriptors, ctx);
    expect(dash.charts.find((c) => c.id === 'form')?.period_scope).toBe('unfiltered');
    expect(dash.period).toBeNull();
    expect(dash.period_applied_to).toBe(0);
    expect(dash.period_scopes).toEqual(['snapshot', 'unfiltered']);
  });

  it('declares a scope on every card', async () => {
    const dash = await buildDashboard(descriptors, ctx, { window });
    expect(
      dash.charts.every((c) => ['filtered', 'snapshot', 'unfiltered'].includes(c.period_scope)),
    ).toBe(true);
  });
});

describe('buildDashboard: output', () => {
  it('uses the given view name and defaults to "all"', async () => {
    expect((await buildDashboard<Ctx>([], ctx)).view).toBe('all');
    expect((await buildDashboard<Ctx>([], ctx, { view: 'profile' })).view).toBe('profile');
  });

  it('accepts a pre-built card envelope', async () => {
    const card = ok('pre').toCard();
    const dash = await buildDashboard<Ctx>(
      [{ id: 'pre', scope: 'snapshot', build: () => card }],
      ctx,
    );
    expect(dash.charts).toHaveLength(1);
  });
});
