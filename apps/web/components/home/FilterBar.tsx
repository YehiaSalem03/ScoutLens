'use client';

import { POSITION_GROUPS, METRICS_CATALOG } from '@scoutlens/shared';
import type { Meta } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { resolveSort } from '@/lib/home-params';
import { strings } from '@/lib/strings';
import { useHomeParams } from '@/lib/use-home-params';

/** Parses a numeric input; empty or invalid clears the filter instead of sending NaN. */
function toNumber(value: string): number | null {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

const LABEL = 'flex flex-col gap-1 text-xs font-medium text-ink-muted';

/**
 * Filters: position chips, age range, minimum minutes, sort metric. Every change resets to
 * page 1 (a page-3 view of a different result set would be misleading). Competition lives in
 * the top-bar switcher, so it is not duplicated here.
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
      className="space-y-3"
      aria-label={strings.home.filtersLabel}
      onSubmit={(e) => e.preventDefault()}
    >
      <div role="group" aria-label={strings.home.positionChips} className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={params.pos === null ? 'primary' : 'secondary'}
          aria-pressed={params.pos === null}
          onClick={() => void setParams({ pos: null, page: null })}
        >
          {strings.home.anyChip}
        </Button>
        {POSITION_GROUPS.map((g) => (
          <Button
            key={g}
            size="sm"
            variant={params.pos === g ? 'primary' : 'secondary'}
            aria-pressed={params.pos === g}
            onClick={() => void setParams({ pos: g, page: null })}
          >
            {strings.positions[g]}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className={LABEL}>
          {strings.home.ageMin}
          <Input
            type="number"
            min={10}
            max={60}
            className="w-20"
            value={params.ageMin ?? ''}
            onChange={(e) => void setParams({ ageMin: toNumber(e.target.value), page: null })}
          />
        </label>
        <label className={LABEL}>
          {strings.home.ageMax}
          <Input
            type="number"
            min={10}
            max={60}
            className="w-20"
            value={params.ageMax ?? ''}
            onChange={(e) => void setParams({ ageMax: toNumber(e.target.value), page: null })}
          />
        </label>
        <label className={LABEL}>
          {strings.home.minMinutes}
          <Input
            type="number"
            min={0}
            step={90}
            className="w-28"
            value={params.minMinutes}
            onChange={(e) =>
              void setParams({ minMinutes: toNumber(e.target.value) ?? 0, page: null })
            }
          />
        </label>
        <label className={LABEL}>
          {strings.home.sortBy}
          <Select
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
          </Select>
        </label>
      </div>
      {params.minMinutes > 0 && (
        <p className="text-xs text-ink-muted">{strings.home.minMinutesReason(params.minMinutes)}</p>
      )}
      {ageUnknownExcluded !== null && ageUnknownExcluded > 0 && (
        <p className="text-xs text-ink-muted">
          {strings.home.ageUnknownExcluded(ageUnknownExcluded)}
        </p>
      )}
    </form>
  );
}
