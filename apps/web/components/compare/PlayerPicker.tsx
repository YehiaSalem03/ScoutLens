'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { Input } from '@/components/ui/Input';
import { fetchPlayerSearch, type PlayerSearchRow } from '@/lib/api';
import { displayName, positionLabel } from '@/lib/format';
import { strings } from '@/lib/strings';

/** Quiet period before typing becomes a request. */
const DEBOUNCE_MS = 250;
/** Shortest query worth sending: one letter matches half the league. */
const MIN_QUERY_CHARS = 2;
const RESULT_LIMIT = 8;

export interface PickedPlayer {
  playerId: number;
  name: string;
}

/**
 * Search combobox (WAI-ARIA combobox + listbox). Players already in the comparison are left out
 * of the results, and once the cap is reached the input is disabled with the reason stated, so
 * a dead control never looks merely broken.
 */
export function PlayerPicker({
  comp,
  excludeIds,
  max,
  dataVersion,
  onPick,
}: {
  comp?: string;
  excludeIds: readonly number[];
  max: number;
  dataVersion: string;
  onPick: (player: PickedPlayer) => void;
}) {
  const listId = useId();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const full = excludeIds.length >= max;

  useEffect(() => {
    const id = setTimeout(() => setQuery(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [text]);

  const enabled = query.length >= MIN_QUERY_CHARS && !full;
  const search = useQuery({
    queryKey: ['picker-search', dataVersion, comp ?? null, query],
    queryFn: () =>
      fetchPlayerSearch({
        q: query,
        comp,
        minMinutes: 0,
        sort: 'minutes',
        dir: 'desc',
        page: 1,
        pageSize: RESULT_LIMIT + max,
      }),
    enabled,
    staleTime: Infinity,
  });
  // One option per player: with no competition filter the search returns a row per season.
  const seen = new Set<number>();
  const options: PlayerSearchRow[] = (search.data?.items ?? [])
    .filter((r) => {
      if (excludeIds.includes(r.player_id) || seen.has(r.player_id)) return false;
      seen.add(r.player_id);
      return true;
    })
    .slice(0, RESULT_LIMIT);

  function choose(row: PlayerSearchRow) {
    onPick({ playerId: row.player_id, name: displayName(row) });
    setText('');
    setQuery('');
    setOpen(false);
    setActive(0);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, Math.max(0, options.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && open && options[active]) {
      e.preventDefault();
      choose(options[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  const showList = open && enabled;
  return (
    <div className="relative max-w-md">
      <label className="block text-xs font-medium text-ink-muted">
        {strings.compare.pickerLabel}
        <Input
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && options[active] ? `${listId}-${active}` : undefined}
          value={text}
          disabled={full}
          placeholder={strings.compare.pickerPlaceholder}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="mt-1"
        />
      </label>
      {full && <p className="mt-1 text-xs text-ink-muted">{strings.compare.pickerFull(max)}</p>}
      <ul
        id={listId}
        role="listbox"
        aria-label={strings.compare.pickerLabel}
        hidden={!showList}
        className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-md border border-line bg-surface shadow-lg"
      >
        {showList && search.isFetching && options.length === 0 && (
          <li role="presentation" className="px-3 py-2 text-sm text-ink-muted">
            {strings.compare.pickerSearching}
          </li>
        )}
        {showList && search.isError && (
          <li role="presentation" className="px-3 py-2 text-sm text-negative">
            {strings.compare.pickerError}
          </li>
        )}
        {showList && search.isSuccess && options.length === 0 && (
          <li role="presentation" className="px-3 py-2 text-sm text-ink-muted">
            {strings.compare.pickerEmpty(query)}
          </li>
        )}
        {showList &&
          options.map((row, i) => (
            <li
              key={`${row.player_id}-${row.comp_season}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // mousedown, not click: the input blurs on mousedown and would close the list first.
              onMouseDown={(e) => {
                e.preventDefault();
                choose(row);
              }}
              className={`cursor-pointer px-3 py-2 text-sm ${i === active ? 'bg-surface-raised' : ''}`}
            >
              {strings.compare.pickerResult(
                displayName(row),
                row.team_name,
                row.position_group ? positionLabel(row.position_group) : null,
              )}
            </li>
          ))}
      </ul>
    </div>
  );
}
