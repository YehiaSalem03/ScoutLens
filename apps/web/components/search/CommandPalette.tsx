'use client';

import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import { cn } from '@/components/ui/cn';
import { strings } from '@/lib/strings';
import { clearRecents, readRecents, recordRecent } from './recents';
import { usePaletteSources, type PaletteGroup, type PaletteItem } from './usePaletteSources';

export { profileHref } from './usePaletteSources';

const GROUP_ORDER: readonly PaletteGroup[] = [
  'recent',
  'players',
  'teams',
  'matches',
  'pages',
  'actions',
];

/**
 * The command palette, opened with Ctrl or Command K, `/` or the top-bar button (the shell owns
 * the shortcuts). One input searches players, teams, matches, pages and actions; with nothing
 * typed it lists recent results, the pages and the actions. Enter or a click opens the highlighted
 * result. It mounts its content only while open, so a closed palette costs nothing.
 */
export function CommandPalette({
  open,
  onOpenChange,
  onShowShortcuts,
  initialText = '',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onShowShortcuts?: () => void;
  /** What was typed while the palette was still loading. */
  initialText?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={strings.search.title}
      initialFocus={inputRef}
    >
      <PaletteBody
        open={open}
        inputRef={inputRef}
        initialText={initialText}
        onClose={() => onOpenChange(false)}
        {...(onShowShortcuts ? { onShowShortcuts } : {})}
      />
    </Dialog>
  );
}

function PaletteBody({
  open,
  inputRef,
  onClose,
  onShowShortcuts,
  initialText,
}: {
  open: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  initialText: string;
  onClose: () => void;
  onShowShortcuts?: () => void;
}) {
  const router = useRouter();
  const listId = useId();
  const [text, setText] = useState(initialText);
  const [active, setActive] = useState(0);
  const [recents, setRecents] = useState(() => readRecents());
  const query = text.trim();
  const sources = usePaletteSources(text, onShowShortcuts ? { onShowShortcuts } : {});

  const groups = useMemo(() => {
    const byGroup: Record<PaletteGroup, PaletteItem[]> = {
      recent:
        query === ''
          ? recents.map((r) => ({
              id: r.id,
              group: 'recent' as const,
              label: r.label,
              ...(r.hint ? { hint: r.hint } : {}),
              href: r.href,
            }))
          : [],
      players: sources.players,
      teams: sources.teams,
      matches: sources.matches,
      pages: sources.pages,
      actions: sources.actions,
    };
    return GROUP_ORDER.map((g) => ({ group: g, items: byGroup[g] })).filter(
      (g) => g.items.length > 0,
    );
  }, [
    query,
    recents,
    sources.players,
    sources.teams,
    sources.matches,
    sources.pages,
    sources.actions,
  ]);
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  useEffect(() => setActive(0), [query, flat.length]);

  // Enter pressed before there was anything to open: the first result of that search is opened.
  const enterWaiting = useRef(false);
  useEffect(() => {
    if (!enterWaiting.current) return;
    if (open && sources.playerStatus === 'loading') return;
    enterWaiting.current = false;
    if (open && sources.playerStatus === 'done' && flat[0]) choose(flat[0]);
  });
  // Typing carries on after any text the palette started with.
  useEffect(() => {
    const input = inputRef.current;
    input?.setSelectionRange(input.value.length, input.value.length);
  }, [inputRef]);

  function choose(item: PaletteItem) {
    onClose();
    if (item.href) {
      if (item.group !== 'actions' && item.group !== 'pages')
        recordRecent({
          id: item.id,
          label: item.label,
          ...(item.hint ? { hint: item.hint } : {}),
          href: item.href,
        });
      router.push(item.href);
    } else item.run?.();
  }

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key.startsWith('Arrow')) enterWaiting.current = false;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, Math.max(0, flat.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && flat[active]) {
      e.preventDefault();
      choose(flat[active]);
    } else if (e.key === 'Enter' && sources.playerStatus === 'loading') {
      e.preventDefault();
      enterWaiting.current = true;
    }
  }

  useEffect(() => {
    document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active, listId]);

  const S = strings.search;
  const status =
    sources.playerStatus === 'loading'
      ? S.loading
      : sources.playerStatus === 'failed'
        ? S.failed
        : query === ''
          ? S.hint
          : flat.length === 0
            ? S.none(query)
            : S.results(flat.length);
  let index = -1;
  return (
    <div onKeyDown={onKeyDown}>
      <div className="flex items-center gap-2 border-b-2 border-line px-3 focus-within:border-magnet-blue">
        <Search aria-hidden="true" className="size-4 shrink-0 text-chalk-2" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={S.label}
          aria-expanded={flat.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={flat[active] ? `${listId}-${active}` : undefined}
          value={text}
          placeholder={S.placeholder}
          onChange={(e) => {
            enterWaiting.current = false;
            setText(e.target.value);
          }}
          className="w-full bg-transparent py-3 text-base text-chalk placeholder:text-chalk-2 focus-visible:outline-none"
        />
      </div>
      <div
        id={listId}
        role="listbox"
        aria-label={S.resultsLabel}
        className="max-h-[min(26rem,55svh)] overflow-y-auto py-1"
      >
        {groups.map((g) => (
          <div key={g.group} role="group" aria-label={S.groups[g.group]}>
            <p aria-hidden="true" className="px-3 pb-1 pt-2 text-sm font-semibold text-chalk-2">
              {S.groups[g.group]}
            </p>
            {g.items.map((item) => {
              index += 1;
              const i = index;
              return (
                <div
                  key={`${g.group}-${item.id}`}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(item)}
                  className={cn(
                    // On a phone the hint goes under the label, and the row is a full touch target.
                    'flex min-h-11 cursor-pointer flex-col items-start justify-center gap-x-3 px-3 py-2 text-base',
                    'sm:min-h-0 sm:flex-row sm:items-center sm:justify-between',
                    i === active && 'bg-slate-2',
                  )}
                >
                  <span className="max-w-full break-words font-medium text-chalk sm:shrink-0 sm:truncate">
                    {item.label}
                  </span>
                  {item.hint ? (
                    <span
                      className={cn(
                        'max-w-full break-words text-sm text-chalk-2 sm:min-w-0 sm:truncate',
                        item.keyHint && 'hidden sm:block',
                      )}
                    >
                      {item.hint}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-2 text-sm text-chalk-2">
        <p role="status">{status}</p>
        {query === '' && recents.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              clearRecents();
              setRecents([]);
            }}
            className="rounded-ctl px-1 underline hover:text-chalk"
          >
            {S.clearRecents}
          </button>
        ) : (
          <p aria-hidden="true" className="hidden sm:block">
            {S.footerHint}
          </p>
        )}
      </div>
    </div>
  );
}
