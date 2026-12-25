'use client';

import { POSITION_GROUPS, METRICS_CATALOG } from '@scoutlens/shared';
import { useId, useState } from 'react';
import type { Meta } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { Input, Select } from '@/components/ui/Input';
import { resolveSort } from '@/lib/home-params';
import { strings } from '@/lib/strings';
import { useHomeParams } from '@/lib/use-home-params';
import { TermInfo } from '@/components/ui/TermHint';

/** Parses a numeric input; empty or invalid clears the filter instead of sending NaN. */
function toNumber(value: string): number | null {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Clearing the position also clears the criteria, which the API only accepts with a position. */
const LEAVE_POSITION = {
  pos: null,
  weights: null,
  min: null,
  profile: null,
  midfield: null,
} as const;

const MIDFIELD_CHOICES = [null, 'six', 'eight'] as const;

const LABEL = 'flex flex-col gap-1 text-sm text-chalk-2';

/**
 * Filters in one compact row: position chips, then age range, minimum minutes and sort. On phones
 * the chips scroll sideways and the rest sits behind "More filters". Every change resets to page 1
 * (a page-3 view of a different result set would be misleading). Competition lives in the top-bar
 * switcher, so it is not duplicated here.
 */
export function FilterBar({
  ageUnknownExcluded,
}: {
  competitions?: Meta['competitions'];
  ageUnknownExcluded: number | null;
}) {
  const [params, setParams] = useHomeParams();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const sort = resolveSort(params);
  return (
    <form
      className="space-y-3"
      aria-label={strings.home.filtersLabel}
      onSubmit={(e) => e.preventDefault()}
    >
      <div className="flex items-start gap-2">
        <div
          role="group"
          aria-label={strings.home.positionChips}
          className="-m-1 flex min-w-0 flex-1 gap-2 overflow-x-auto p-1 md:flex-wrap md:overflow-visible [&>button]:shrink-0"
        >
          <Button
            size="sm"
            variant={params.pos === null ? 'primary' : 'secondary'}
            aria-pressed={params.pos === null}
            onClick={() => void setParams({ ...LEAVE_POSITION, page: null })}
          >
            {strings.home.anyChip}
          </Button>
          {POSITION_GROUPS.map((g) => (
            <Button
              key={g}
              size="sm"
              variant={params.pos === g ? 'primary' : 'secondary'}
              aria-pressed={params.pos === g}
              onClick={() =>
                void setParams({
                  pos: g,
                  // Weights and floors are percentiles within one position: they do not carry over.
                  ...(params.pos === g
                    ? {}
                    : { weights: null, min: null, profile: null, midfield: null }),
                  page: null,
                })
              }
            >
              {strings.positions[g]}
            </Button>
          ))}
        </div>
        <Button
          size="sm"
          className="shrink-0 md:hidden"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? strings.home.fewerFilters : strings.home.moreFilters}
        </Button>
      </div>
      {/* Under the chips on every screen size: it is part of the position that was just chosen. */}
      {params.pos === 'DM_CM' && (
        <div className="space-y-1">
          <div
            role="group"
            aria-label={strings.home.midfield.label}
            className="flex flex-wrap gap-2"
          >
            {MIDFIELD_CHOICES.map((choice) => (
              <Button
                key={choice ?? 'any'}
                size="sm"
                variant={params.midfield === choice ? 'primary' : 'secondary'}
                aria-pressed={params.midfield === choice}
                onClick={() => void setParams({ midfield: choice, page: null })}
              >
                {strings.home.midfield[choice ?? 'any']}
              </Button>
            ))}
          </div>
          {params.midfield && <p className="text-sm text-chalk-2">{strings.home.midfield.note}</p>}
        </div>
      )}
      <div
        id={panelId}
        className={cn('flex-wrap items-end gap-3', open ? 'flex' : 'hidden md:flex')}
      >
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
            value={sort}
            onChange={(e) => void setParams({ sort: e.target.value, page: null })}
          >
            <option value="name">{strings.home.columns.player}</option>
            <option value="minutes">{strings.home.columns.minutes}</option>
            <option value="age">{strings.home.columns.age}</option>
            <option value="matches">{strings.home.columns.matches}</option>
            {sort === 'score' && <option value="score">{strings.home.score.column}</option>}
            {METRICS_CATALOG.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </Select>
        </label>
        {METRICS_CATALOG.some((m) => m.id === sort) && (
          <div role="group" aria-label={strings.home.basisLabel} className={LABEL}>
            <span className="flex items-center">
              <span aria-hidden="true">{strings.home.basisLabel}</span>
              <TermInfo term="per90" />
            </span>
            <div className="flex gap-1">
              {(['total', 'per90'] as const).map((basis) => (
                <Button
                  key={basis}
                  size="sm"
                  variant={params.basis === basis ? 'primary' : 'secondary'}
                  aria-pressed={params.basis === basis}
                  onClick={() => void setParams({ basis, page: null })}
                >
                  {basis === 'total' ? strings.home.basisTotal : strings.home.basisPer90}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
      {params.minMinutes > 0 && (
        <p className="text-sm text-chalk-2">{strings.home.minMinutesReason(params.minMinutes)}</p>
      )}
      {ageUnknownExcluded !== null && ageUnknownExcluded > 0 && (
        <p className="text-sm text-chalk-2">
          {strings.home.ageUnknownExcluded(ageUnknownExcluded)}
        </p>
      )}
    </form>
  );
}
