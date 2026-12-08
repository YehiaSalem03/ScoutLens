'use client';

import { POSITION_GROUPS, METRICS_CATALOG } from '@scoutlens/shared';
import type { Meta } from '@/lib/api';
import { resolveSort } from '@/lib/home-params';
import { strings } from '@/lib/strings';
import { useHomeParams } from '@/lib/use-home-params';

const FIELD = 'rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-ink';

/** Parses a numeric input; empty or invalid clears the filter instead of sending NaN. */
function toNumber(value: string): number | null {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Filters: position, age range, minimum minutes, sort metric. Every change resets to page 1
 * (a page-3 view of a different result set would be misleading). Competition lives in the
 * top-bar switcher, so it is not duplicated here.
 */
export function FilterBar({
  ageUnknownExcluded,
}: {
  competitions?: Meta['competitions'];
  ageUnknownExcluded: number | null;
}) {
  const [params, setParams] = useHomeParams();
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      aria-label="Filters"
      onSubmit={(e) => e.preventDefault()}
    >
      <label className="flex flex-col gap-1 text-xs text-ink-muted">
        {strings.home.position}
        <select
          className={FIELD}
          value={params.pos ?? ''}
          onChange={(e) =>
            void setParams({
              pos: (POSITION_GROUPS as readonly string[]).includes(e.target.value)
                ? (e.target.value as (typeof POSITION_GROUPS)[number])
                : null,
              page: null,
            })
          }
        >
          <option value="">{strings.home.anyPosition}</option>
          {POSITION_GROUPS.map((g) => (
            <option key={g} value={g}>
              {strings.positions[g]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-muted">
        {strings.home.ageMin}
        <input
          type="number"
          min={10}
          max={60}
          className={`${FIELD} w-20`}
          value={params.ageMin ?? ''}
          onChange={(e) => void setParams({ ageMin: toNumber(e.target.value), page: null })}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-muted">
        {strings.home.ageMax}
        <input
          type="number"
          min={10}
          max={60}
          className={`${FIELD} w-20`}
          value={params.ageMax ?? ''}
          onChange={(e) => void setParams({ ageMax: toNumber(e.target.value), page: null })}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-muted">
        {strings.home.minMinutes}
        <input
          type="number"
          min={0}
          step={90}
          className={`${FIELD} w-24`}
          value={params.minMinutes}
          onChange={(e) =>
            void setParams({ minMinutes: toNumber(e.target.value) ?? 0, page: null })
          }
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-muted">
        {strings.home.sortBy}
        <select
          className={FIELD}
          value={resolveSort(params)}
          onChange={(e) => void setParams({ sort: e.target.value, page: null })}
        >
          <option value="name">{strings.home.columns.player}</option>
          <option value="minutes">{strings.home.columns.minutes}</option>
          <option value="age">{strings.home.columns.age}</option>
          <option value="matches">{strings.home.columns.matches}</option>
          {METRICS_CATALOG.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
      {params.minMinutes > 0 && (
        <p className="basis-full text-xs text-ink-muted">{strings.home.minMinutesReason(params.minMinutes)}</p>
      )}
      {ageUnknownExcluded !== null && ageUnknownExcluded > 0 && (
        <p className="text-xs text-ink-muted">
          {strings.home.ageUnknownExcluded(ageUnknownExcluded)}
        </p>
      )}
    </form>
  );
}
