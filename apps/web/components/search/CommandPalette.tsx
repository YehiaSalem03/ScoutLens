'use client';

import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { fetchPlayerSearch, type PlayerSearchRow } from '@/lib/api';
import { displayName, positionLabel } from '@/lib/format';
import { strings } from '@/lib/strings';

/** Quiet period before typing becomes a request, and the shortest query worth sending. */
const DEBOUNCE_MS = 250;
const MIN_QUERY_CHARS = 2;
const RESULT_LIMIT = 8;

export function profileHref(row: Pick<PlayerSearchRow, 'player_id' | 'comp_season'>): string {
  return `/players/${row.player_id}?comp=${encodeURIComponent(row.comp_season)}`;
}

/**
 * Global player search, opened with Cmd/Ctrl+K or the top-bar button. Reuses GET /players/search;
 * Enter (or a click) opens the highlighted player's profile. The dialog mounts only while open, so
 * a closed palette costs nothing and holds no stale results.
 */
export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);
  return open ? <PaletteDialog onClose={() => onOpenChange(false)} /> : null;
}

type Phase = 'idle' | 'loading' | 'done' | 'failed';

function PaletteDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [rows, setRows] = useState<PlayerSearchRow[]>([]);
  const [phase, setPhase] = useState<Phase>('idle');
  const [active, setActive] = useState(0);
  const query = text.trim();

  useEffect(() => inputRef.current?.focus(), []);
  useEffect(() => {
    if (query.length < MIN_QUERY_CHARS) {
      setRows([]);
      setPhase('idle');
      return;
    }
    let live = true;
    setPhase('loading');
    const id = setTimeout(() => {
      fetchPlayerSearch({
        q: query,
        minMinutes: 0,
        sort: 'minutes',
        dir: 'desc',
        page: 1,
        pageSize: 24,
      })
        .then((page) => {
          if (!live) return;
          // One row per player: with no competition filter the search returns a row per season.
          const seen = new Set<number>();
          setRows(
            page.items
              .filter((r) => !seen.has(r.player_id) && !!seen.add(r.player_id))
              .slice(0, RESULT_LIMIT),
          );
          setActive(0);
          setPhase('done');
        })
        .catch(() => live && setPhase('failed'));
    }, DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [query]);

  function choose(row: PlayerSearchRow) {
    onClose();
    router.push(profileHref(row));
  }

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, Math.max(0, rows.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && rows[active]) {
      e.preventDefault();
      choose(rows[active]);
    }
  }

  const S = strings.search;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]">
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-canvas/80 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={S.title}
        onKeyDown={onKeyDown}
        className="relative w-full max-w-lg overflow-hidden rounded-lg border border-line-strong bg-surface shadow-xl"
      >
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Search aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label={S.label}
            aria-expanded={rows.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={rows[active] ? `${listId}-${active}` : undefined}
            value={text}
            placeholder={S.placeholder}
            onChange={(e) => setText(e.target.value)}
            className="w-full bg-transparent py-3 text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
        </div>
        <ul
          id={listId}
          role="listbox"
          aria-label={S.resultsLabel}
          className="max-h-80 overflow-y-auto"
        >
          {rows.map((row, i) => (
            <li
              key={row.player_id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(row)}
              className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm ${i === active ? 'bg-surface-raised' : ''}`}
            >
              <span className="font-medium text-ink">{displayName(row)}</span>
              <span className="truncate text-xs text-ink-muted">
                {[row.team_name, row.position_group ? positionLabel(row.position_group) : null]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </li>
          ))}
        </ul>
        <p role="status" className="border-t border-line px-3 py-2 text-xs text-ink-muted">
          {phase === 'loading'
            ? S.loading
            : phase === 'failed'
              ? S.failed
              : phase === 'done'
                ? rows.length === 0
                  ? S.none(query)
                  : S.results(rows.length)
                : S.hint}
        </p>
      </div>
    </div>
  );
}
