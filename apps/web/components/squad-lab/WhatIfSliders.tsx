'use client';

import { useId } from 'react';
import { ADJUSTMENT, MINUTES_SHARE, type Assumptions } from '@/lib/squad-lab-params';
import { strings } from '@/lib/strings';
import { Term } from '@/components/ui/Term';

/**
 * The three assumptions behind the estimate. The league adjustment is hidden when the database
 * has one competition: there is no other league to adjust from, and a control that cannot do
 * anything would invite the question "what does this change?".
 */
export function WhatIfSliders({
  value,
  onChange,
  showAdjustment,
}: {
  value: Assumptions;
  onChange: (next: Assumptions) => void;
  showAdjustment: boolean;
}) {
  const T = strings.squadLab;
  const id = useId();
  return (
    <fieldset className="space-y-3 rounded-board border border-line p-3">
      <legend className="px-1 text-sm font-medium">{T.slidersTitle}</legend>
      <div>
        <label htmlFor={`${id}-share`} className="flex justify-between text-sm">
          {T.minutesShare}
          <output htmlFor={`${id}-share`}>{Math.round(value.minutesShare * 100)}%</output>
        </label>
        <input
          id={`${id}-share`}
          type="range"
          className="w-full"
          min={MINUTES_SHARE.min}
          max={MINUTES_SHARE.max}
          step={MINUTES_SHARE.step}
          value={value.minutesShare}
          aria-describedby={`${id}-share-hint`}
          onChange={(e) => onChange({ ...value, minutesShare: Number(e.target.value) })}
        />
        <p id={`${id}-share-hint`} className="text-sm text-chalk-2">
          {T.minutesShareHint}
        </p>
      </div>
      <div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={value.finishingRegresses}
            aria-describedby={`${id}-fin-hint`}
            onChange={(e) => onChange({ ...value, finishingRegresses: e.target.checked })}
          />
          <Term id="finishing">{T.finishing}</Term>
        </label>
        <p id={`${id}-fin-hint`} className="text-sm text-chalk-2">
          {T.finishingHint}
        </p>
      </div>
      {showAdjustment && (
        <div data-testid="adjustment-control">
          <label htmlFor={`${id}-adj`} className="flex justify-between text-sm">
            {T.adjustment}
            <output htmlFor={`${id}-adj`}>x{value.adjustment.toFixed(2)}</output>
          </label>
          <input
            id={`${id}-adj`}
            type="range"
            className="w-full"
            min={ADJUSTMENT.min}
            max={ADJUSTMENT.max}
            step={ADJUSTMENT.step}
            value={value.adjustment}
            aria-describedby={`${id}-adj-hint`}
            onChange={(e) => onChange({ ...value, adjustment: Number(e.target.value) })}
          />
          <p id={`${id}-adj-hint`} className="text-sm text-chalk-2">
            {T.adjustmentHint}
          </p>
        </div>
      )}
    </fieldset>
  );
}
