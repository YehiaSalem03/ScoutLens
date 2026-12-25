'use client';

import { archetypeById, metricById } from '@scoutlens/shared';
import { Minus, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { parsePairs, serialisePairs, type CriterionPair } from '@/lib/home-params';
import { strings } from '@/lib/strings';
import { useHomeParams } from '@/lib/use-home-params';

const labelOf = (id: string): string => metricById(id)?.label ?? id;

const CHIP =
  'inline-flex items-center gap-1 rounded-ctl border border-line-strong bg-slate-2 py-1 pl-2.5 pr-1 text-sm text-chalk';
const MINI =
  'inline-flex size-6 items-center justify-center rounded-ctl text-chalk-2 transition-colors duration-(--dur-1) hover:bg-slate hover:text-chalk disabled:opacity-40';

/** A percentile floor, edited as text and applied on blur or Enter so each keystroke is not a request. */
function FloorInput({ pair, onCommit }: { pair: CriterionPair; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState(String(pair.n));
  const [seen, setSeen] = useState(pair.n);
  if (seen !== pair.n) {
    setSeen(pair.n);
    setDraft(String(pair.n));
  }
  function commit() {
    const n = Math.round(Number(draft));
    if (draft.trim() === '' || !Number.isFinite(n)) return setDraft(String(pair.n));
    const clamped = Math.min(99, Math.max(0, n));
    setDraft(String(clamped));
    if (clamped !== pair.n) onCommit(clamped);
  }
  return (
    <input
      type="number"
      min={0}
      max={99}
      inputMode="numeric"
      aria-label={strings.home.criteria.minInput(labelOf(pair.metric_id))}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
      className="num w-14 rounded-ctl border border-line-strong bg-slate px-1.5 py-0.5 text-center text-sm text-chalk"
    />
  );
}

/**
 * The applied search criteria as editable chips: each weight with a 1 to 3 stepper, each
 * percentile floor as an editable number, and the role, all removable. They are the URL's
 * `weights`, `min` and `role`, so editing a chip is editing the shareable link. When the weights
 * came from a player type, "How this type is built" gives the reason for each metric.
 */
export function CriteriaChips({ excluded }: { excluded: number }) {
  const [params, setParams] = useHomeParams();
  const [open, setOpen] = useState(false);
  const H = strings.home.criteria;
  const weights = parsePairs(params.weights);
  const mins = parsePairs(params.min);
  const preset = params.profile ? archetypeById(params.profile) : undefined;
  if (weights.length === 0 && mins.length === 0 && !params.role) return null;

  function write(next: { weights?: CriterionPair[]; min?: CriterionPair[] }) {
    const w = next.weights ?? weights;
    const m = next.min ?? mins;
    void setParams({
      weights: serialisePairs(w),
      min: serialisePairs(m),
      // A list sorted by score has nothing to sort by once the weights are gone.
      ...(w.length === 0 && params.sort === 'score' ? { sort: null } : {}),
      page: null,
    });
  }
  const setWeight = (id: string, n: number) =>
    write({ weights: weights.map((p) => (p.metric_id === id ? { ...p, n } : p)) });
  const edited =
    !!preset &&
    (serialisePairs(weights) !==
      serialisePairs(preset.weights.map((w) => ({ metric_id: w.metric_id, n: w.weight }))) ||
      serialisePairs(mins) !==
        serialisePairs(preset.thresholds.map((t) => ({ metric_id: t.metric_id, n: t.min }))));

  return (
    <section aria-label={H.label} className="space-y-3 rounded-board border-2 border-line p-3">
      {weights.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-1 text-sm font-medium text-chalk-2">{H.weightsTitle}</p>
          {weights.map((w) => (
            <span key={w.metric_id} className={CHIP}>
              {labelOf(w.metric_id)}
              <button
                type="button"
                className={MINI}
                aria-label={H.lower(labelOf(w.metric_id))}
                disabled={w.n <= 1}
                onClick={() => setWeight(w.metric_id, w.n - 1)}
              >
                <Minus aria-hidden="true" className="size-3.5" />
              </button>
              <span
                className="num min-w-4 text-center font-semibold"
                aria-label={H.weightValue(w.n)}
              >
                {w.n}
              </span>
              <button
                type="button"
                className={MINI}
                aria-label={H.raise(labelOf(w.metric_id))}
                disabled={w.n >= 3}
                onClick={() => setWeight(w.metric_id, w.n + 1)}
              >
                <Plus aria-hidden="true" className="size-3.5" />
              </button>
              <button
                type="button"
                className={MINI}
                aria-label={H.remove(labelOf(w.metric_id))}
                onClick={() =>
                  write({ weights: weights.filter((p) => p.metric_id !== w.metric_id) })
                }
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}
      {(mins.length > 0 || params.role) && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-1 text-sm font-medium text-chalk-2">{H.minTitle}</p>
          {mins.map((m) => (
            <span key={m.metric_id} className={CHIP}>
              {labelOf(m.metric_id)} ≥
              <FloorInput
                pair={m}
                onCommit={(n) =>
                  write({ min: mins.map((p) => (p.metric_id === m.metric_id ? { ...p, n } : p)) })
                }
              />
              <span className="text-chalk-2">{H.percentileSuffix}</span>
              <button
                type="button"
                className={MINI}
                aria-label={H.remove(labelOf(m.metric_id))}
                onClick={() => write({ min: mins.filter((p) => p.metric_id !== m.metric_id) })}
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </span>
          ))}
          {params.role && (
            <span className={CHIP}>
              {H.role(params.role)}
              <button
                type="button"
                className={MINI}
                aria-label={H.remove(H.role(params.role))}
                onClick={() => void setParams({ role: null, page: null })}
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </span>
          )}
        </div>
      )}
      {weights.length > 0 && <p className="max-w-prose text-sm text-chalk-2">{H.scoreNote}</p>}
      {excluded > 0 && (
        <p className="text-sm text-chalk-2" data-testid="criteria-excluded">
          {H.excluded(excluded)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {preset && (
          <Button
            size="sm"
            aria-expanded={open}
            aria-controls="profile-reasons"
            onClick={() => setOpen((v) => !v)}
          >
            {H.how}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            void setParams({
              weights: null,
              min: null,
              role: null,
              profile: null,
              ...(params.sort === 'score' ? { sort: null } : {}),
              page: null,
            })
          }
        >
          {H.clearAll}
        </Button>
      </div>
      {preset && (
        <div id="profile-reasons" hidden={!open} className={cn('space-y-2', !open && 'hidden')}>
          <p className="text-base text-chalk">
            {preset.label}: {preset.description}
          </p>
          {edited && <p className="text-sm text-warn">{H.edited}</p>}
          <ul aria-label={H.reasonsLabel} className="space-y-1 text-base">
            {preset.weights.map((w) => (
              <li key={w.metric_id}>
                <span className="font-semibold">{labelOf(w.metric_id)}</span>
                <span className="num text-chalk-2"> (weight {w.weight})</span>: {w.reason}
              </li>
            ))}
            {preset.thresholds.map((t) => (
              <li key={`min-${t.metric_id}`} className="text-chalk-2">
                {H.floorLine(labelOf(t.metric_id), t.min)}
              </li>
            ))}
          </ul>
          <p className="text-sm text-chalk-2">
            {H.minutesLine(preset.minMinutes)} {preset.provenance}.
          </p>
        </div>
      )}
    </section>
  );
}
