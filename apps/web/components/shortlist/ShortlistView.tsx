'use client';

import Link from 'next/link';
import { EmptyState } from '@/components/ui/EmptyState';
import { useShortlist } from '@/lib/storage/use-shortlist';
import {
  addTag,
  moveEntry,
  removeEntry,
  removeTag,
  setNotes,
  shortlistStore,
} from '@/lib/storage/shortlist-store';
import { strings } from '@/lib/strings';
import { Board } from './Board';
import { ExportImport } from './ExportImport';
import type { MiniActions } from './PlayerCardMini';
import { StorageBanner } from './StorageBanner';

const actions: MiniActions = {
  move: (k, c) => shortlistStore.update((d) => moveEntry(d, k, c)),
  remove: (k) => shortlistStore.update((d) => removeEntry(d, k)),
  notes: (k, n) => shortlistStore.update((d) => setNotes(d, k, n)),
  addTag: (k, t) => shortlistStore.update((d) => addTag(d, k, t)),
  removeTag: (k, t) => shortlistStore.update((d) => removeTag(d, k, t)),
};

export function ShortlistView() {
  const { data, persistent, loadWarning } = useShortlist();
  const T = strings.shortlist;
  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{T.title}</h1>
        <p className="text-sm text-ink-muted">{T.intro}</p>
      </div>
      <StorageBanner persistent={persistent} loadWarning={loadWarning} />
      {data.entries.length === 0 ? (
        <EmptyState
          title={T.empty}
          action={
            <Link
              href="/"
              className="rounded-md border border-line px-3 py-1.5 text-sm text-brand-500 hover:bg-surface-raised"
            >
              {T.emptyAction}
            </Link>
          }
        >
          {T.intro}
        </EmptyState>
      ) : (
        <Board entries={data.entries} actions={actions} />
      )}
      <ExportImport data={data} onImport={(d) => shortlistStore.replace(d)} />
    </div>
  );
}
