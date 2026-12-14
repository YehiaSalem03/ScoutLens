'use client';

import { Select } from '@/components/ui/Input';
import type { MatchDetail } from '@/lib/api';
import { displayName } from '@/lib/format';
import { strings } from '@/lib/strings';
import type { LegacyFocus } from './replay-model';

const R = strings.replay;

/** Pick one player of the match; the stream then carries that player's running totals. */
export function FocusPlayerSelect({
  lineups,
  value,
  onChange,
  teamNames,
}: {
  lineups: MatchDetail['lineups'];
  value: number | null;
  onChange: (id: number | null) => void;
  teamNames: Record<'home' | 'away', string>;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-chalk-2">{R.focusLabel}</span>
      <Select
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
        className="max-w-56"
      >
        <option value="">{R.focusNone}</option>
        {(['home', 'away'] as const).map((side) => (
          <optgroup key={side} label={teamNames[side]}>
            {lineups[side].map((p) => (
              <option key={p.player_id} value={p.player_id}>
                {displayName(p)}
              </option>
            ))}
          </optgroup>
        ))}
      </Select>
    </label>
  );
}

/** The followed player's running totals; n/a where the model was not applied. */
export function FocusTotals({ focus, name }: { focus: LegacyFocus | null; name: string | null }) {
  if (!focus) {
    return (
      <section aria-labelledby="focus-title" className="space-y-1">
        <h2 id="focus-title" className="text-lg">
          {R.focusTitle}
        </h2>
        <p className="text-sm text-chalk-2">{R.focusIdle}</p>
      </section>
    );
  }
  const t = focus.totals;
  const fmt = (v: number | null, d = 2) => (v === null ? R.focusNa : v.toFixed(d));
  const cells: [string, string][] = [
    [R.focusTotals.events, String(t.events)],
    [R.focusTotals.shots, String(t.shots)],
    [R.focusTotals.goals, String(t.goals)],
    [R.focusTotals.xg, fmt(t.xg)],
    [R.focusTotals.xt, fmt(t.xt_added, 3)],
  ];
  return (
    <section aria-labelledby="focus-title" className="space-y-2" data-testid="focus-totals">
      <h2 id="focus-title" className="text-lg">
        {R.focusTitle}
        {name ? `: ${name}` : ''}
      </h2>
      <dl className="grid grid-cols-5 gap-2 text-center text-sm tabular-nums">
        {cells.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-chalk-2">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
