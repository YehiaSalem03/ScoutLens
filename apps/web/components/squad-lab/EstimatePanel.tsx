'use client';

import NumberFlow from '@number-flow/react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { cn } from '@/components/ui/cn';
import type { WhatIfResult } from '@/lib/api';
import { dur, ease } from '@/lib/motion';
import { signed } from '@/lib/squad-lab-params';
import { strings } from '@/lib/strings';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { Term } from '@/components/ui/Term';
import { TermInfo } from '@/components/ui/TermHint';

export type EstimateState =
  | { kind: 'idle'; message: string }
  | { kind: 'loading' }
  | { kind: 'error'; retry: () => void }
  /** `stale`: the figures of the previous slider setting, while the new ones are on their way. */
  | { kind: 'ready'; result: WhatIfResult; stale?: boolean };

const TENTHS = { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false } as const;
const ROLL = { duration: dur.slow * 1000, easing: `cubic-bezier(${ease.chalk.join(', ')})` };

/** One rolling figure, fed the exact text ("+3.5") so it cannot round differently from it. */
function Figure({ text }: { text: string }) {
  const sign = /^[+-]/.exec(text)?.[0] ?? '';
  return (
    <NumberFlow
      value={Number(text.slice(sign.length))}
      prefix={sign}
      format={TENTHS}
      locales="en-US"
      transformTiming={ROLL}
      spinTiming={ROLL}
    />
  );
}

/**
 * A sentence whose figures roll to their new values. The plain sentence is what screen readers
 * get; the rolling copy is only a picture of it, built from the same string function.
 */
function Rolling({
  figures,
  sentence,
}: {
  figures: string[];
  sentence: (...figures: string[]) => string;
}) {
  const reduced = useReducedMotion();
  const plain = sentence(...figures);
  if (reduced) return plain;
  // Odd parts are the figure positions.
  const parts = sentence(...figures.map((_, i) => `\u0000${i}\u0000`)).split('\u0000');
  return (
    <>
      <span className="sr-only">{plain}</span>
      <span aria-hidden="true" className="sl-roll">
        {parts.map((part, i) =>
          i % 2 === 1 ? <Figure key={part} text={figures[Number(part)]!} /> : part,
        )}
      </span>
    </>
  );
}

/**
 * The estimate, always badged "Estimate". Numbers are shown exactly as the API rounded them
 * (0.1 xG, 0.5 goals): re-formatting to more places would claim precision the method lacks.
 * xG against is stated as not estimated, with the API's reason, never shown as 0.
 */
export function EstimatePanel({
  state,
  names,
}: {
  state: EstimateState;
  /** Display names of the swap (the API only carries legal names). */ names?: {
    outgoing?: string;
    incoming?: string;
  };
}) {
  const T = strings.squadLab;
  return (
    <section
      aria-label={T.estimateTitle}
      data-testid="estimate-panel"
      className="space-y-3 rounded-board border border-line p-4"
    >
      <div className="flex items-center gap-2">
        <h2 className="font-medium">{T.estimateTitle}</h2>
        <span className="rounded-full bg-marker/15 px-2 py-0.5 text-sm text-marker">{T.badge}</span>
      </div>
      <Body state={state} names={names} />
    </section>
  );
}

function Body({
  state,
  names,
}: {
  state: EstimateState;
  names: { outgoing?: string; incoming?: string } | undefined;
}) {
  const T = strings.squadLab;
  if (state.kind === 'idle') return <p className="text-sm text-chalk-2">{state.message}</p>;
  if (state.kind === 'loading')
    return (
      <p role="status" className="text-sm text-chalk-2">
        {T.loading}
      </p>
    );
  if (state.kind === 'error') {
    return (
      <EmptyState title={T.errorTitle} action={<Button onClick={state.retry}>{T.retry}</Button>}>
        {T.errorBody}
      </EmptyState>
    );
  }
  const r = state.result;
  if (!r.available || !r.delta) {
    return <EmptyState title={T.unavailableTitle}>{r.reason ?? ''}</EmptyState>;
  }
  const current = r.current?.xg_for_per_match;
  const projected = r.projected?.xg_for_per_match;
  return (
    <div
      aria-busy={state.stale || undefined}
      className={cn('space-y-3 motion-safe:transition-opacity', state.stale && 'opacity-60')}
    >
      {r.outgoing && r.incoming && (
        <p className="text-sm text-chalk-2">
          {T.swapLine(names?.outgoing ?? r.outgoing.name, names?.incoming ?? r.incoming.name)}
        </p>
      )}
      <p className="text-2xl font-semibold" data-testid="estimate-season-goals">
        <Rolling
          figures={[signed(r.delta.season_goals, 1)]}
          sentence={(goals) => T.seasonGoals(goals!, r.matches ?? 0)}
        />
      </p>
      <p className="text-sm" data-testid="estimate-per-match">
        <Rolling figures={[signed(r.delta.xg_for_per_match, 1)]} sentence={T.perMatch} />
        <TermInfo term="xg" />
      </p>
      {current != null && projected != null && (
        <p className="text-sm text-chalk-2">
          <Rolling figures={[current.toFixed(1), projected.toFixed(1)]} sentence={T.teamNow} />
        </p>
      )}
      <p className="text-sm" data-testid="estimate-range">
        {r.range ? (
          <Rolling
            figures={[signed(r.range.season_goals_low, 1), signed(r.range.season_goals_high, 1)]}
            sentence={T.range}
          />
        ) : (
          r.range_reason
        )}
      </p>
      {r.range && <p className="text-sm text-chalk-2">{r.range.method}</p>}
      <p className="text-sm" data-testid="estimate-xga">
        <span className="font-medium">
          <Term id="xg">{T.xgAgainst}</Term>:{' '}
        </span>
        {r.delta.xg_against.reason}
      </p>
      <div>
        <h3 className="text-sm font-medium">{T.assumptionsTitle}</h3>
        <ul className="list-disc space-y-1 pl-5 text-sm text-chalk-2">
          {r.assumptions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </div>
      <p className="text-sm text-chalk-2">{r.caveat}</p>
    </div>
  );
}
