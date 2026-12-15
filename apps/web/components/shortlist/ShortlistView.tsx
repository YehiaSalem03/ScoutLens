'use client';

import Link from 'next/link';
import { parseAsStringLiteral, useQueryState } from 'nuqs';
import { notifyUndo } from '@/components/layout/toasts';
import { Button, buttonClass } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { MagnetToken, initialsOf } from '@/components/ui/MagnetToken';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import { useShortlist } from '@/lib/storage/use-shortlist';
import { entryKey, type ShortlistData } from '@/lib/storage/shortlist-schema';
import {
  addEntry,
  addTag,
  moveEntry,
  removeEntry,
  removeTag,
  setNotes,
  setRating,
  shortlistStore,
  type NewEntry,
} from '@/lib/storage/shortlist-store';
import { strings } from '@/lib/strings';
import { Board } from './Board';
import { ExportImport } from './ExportImport';
import { ShadowTeam } from './ShadowTeam';
import type { MiniActions } from './PlayerCardMini';
import { StorageBanner } from './StorageBanner';

const find = (data: ShortlistData, key: string) => data.entries.find((e) => entryKey(e) === key);

/**
 * Changes apply to the store at once (it is local, so there is nothing to wait for and nothing to
 * roll back), and a move or a removal says so in a toast with Undo, which puts the card back where
 * it was.
 */
const actions: MiniActions = {
  move: (key, column) => {
    const before = find(shortlistStore.getSnapshot().data, key);
    if (!before || before.column === column) return;
    shortlistStore.update((d) => moveEntry(d, key, column));
    notifyUndo(
      strings.shortlist.moved(before.name, strings.shortlist.columns[column] ?? column),
      () => shortlistStore.update((d) => moveEntry(d, key, before.column)),
    );
  },
  remove: (key) => {
    const data = shortlistStore.getSnapshot().data;
    const removed = find(data, key);
    if (!removed) return;
    const index = data.entries.indexOf(removed);
    shortlistStore.update((d) => removeEntry(d, key));
    notifyUndo(strings.shortlist.removed(removed.name), () =>
      shortlistStore.update((d) => {
        if (find(d, key)) return d;
        const entries = [...d.entries];
        entries.splice(Math.min(index, entries.length), 0, removed);
        return { ...d, entries };
      }),
    );
  },
  rating: (k, r) => shortlistStore.update((d) => setRating(d, k, r)),
  notes: (k, n) => shortlistStore.update((d) => setNotes(d, k, n)),
  addTag: (k, t) => shortlistStore.update((d) => addTag(d, k, t)),
  removeTag: (k, t) => shortlistStore.update((d) => removeTag(d, k, t)),
};

/** Adds the starter players in one go; Undo takes exactly those back out. */
function startWith(players: readonly NewEntry[]) {
  shortlistStore.update((d) => players.reduce((acc, p) => addEntry(acc, p), d));
  notifyUndo(strings.shortlist.startedToast, () =>
    shortlistStore.update((d) => ({
      ...d,
      entries: d.entries.filter((e) => !players.some((p) => entryKey(p) === entryKey(e))),
    })),
  );
}

export function ShortlistView({ starters = null }: { starters?: readonly NewEntry[] | null }) {
  const { data, persistent, loadWarning } = useShortlist();
  const T = strings.shortlist;
  const [view, setView] = useQueryState(
    'view',
    parseAsStringLiteral(['board', 'shadow'] as const).withDefault('board'),
  );
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-3xl">{T.title}</h1>
        <p className="mt-1 max-w-prose text-base text-chalk-2">{T.intro}</p>
      </div>
      <StorageBanner persistent={persistent} loadWarning={loadWarning} />
      {data.entries.length === 0 ? (
        <EmptyState
          title={T.empty}
          action={
            <>
              {starters && starters.length > 0 && (
                <Button variant="primary" onClick={() => startWith(starters)}>
                  {T.startAction}
                </Button>
              )}
              <Link href="/" className={buttonClass('secondary', 'md')}>
                {T.emptyAction}
              </Link>
            </>
          }
        >
          {starters && starters.length > 0 ? (
            <span className="flex flex-col items-center gap-3">
              <span>{T.startBody}</span>
              <span className="flex flex-wrap justify-center gap-4" data-testid="starters">
                {starters.map((p) => (
                  <span key={entryKey(p)} className="flex items-center gap-2 text-chalk">
                    <MagnetToken name="" initials={initialsOf(p.name)} tone="red" size="sm" />
                    <span>{p.name}</span>
                  </span>
                ))}
              </span>
            </span>
          ) : (
            T.intro
          )}
        </EmptyState>
      ) : (
        <Tabs value={view} onValueChange={(v) => void setView(v === 'shadow' ? 'shadow' : null)}>
          <TabsList aria-label={T.views.label}>
            <TabsTrigger value="board">{T.views.board}</TabsTrigger>
            <TabsTrigger value="shadow">{T.views.shadow}</TabsTrigger>
          </TabsList>
          <TabsContent value="board">
            <Board entries={data.entries} actions={actions} />
          </TabsContent>
          <TabsContent value="shadow">
            <ShadowTeam data={data} />
          </TabsContent>
        </Tabs>
      )}
      <ExportImport data={data} onImport={(d) => shortlistStore.replace(d)} />
    </div>
  );
}
