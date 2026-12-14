'use client';

import { Fragment } from 'react';
import { Dialog, DialogClose } from '@/components/ui/Dialog';
import { Kbd } from '@/components/ui/Kbd';
import { keyCaps, useModLabel, useShortcuts, type Shortcut } from '@/lib/shortcuts';
import { strings } from '@/lib/strings';

/** The `?` sheet: every registered shortcut, grouped by where it works. */
export function ShortcutSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const shortcuts = useShortcuts();
  const mod = useModLabel();
  const groups: { title: string; items: Shortcut[] }[] = [
    { title: strings.shortcuts.scopeGlobal, items: shortcuts.filter((s) => s.scope !== 'profile') },
    {
      title: strings.shortcuts.scopeProfile,
      items: shortcuts.filter((s) => s.scope === 'profile'),
    },
  ].filter((g) => g.items.length > 0);
  const S = strings.shortcuts;
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={S.title} hideTitle={false}>
      <div className="max-h-[70vh] overflow-y-auto px-4 pb-4">
        <p className="text-sm text-chalk-2">{S.intro}</p>
        {groups.map((g) => (
          <section key={g.title} className="mt-4">
            <h3 className="text-base font-semibold text-chalk">{g.title}</h3>
            <ul className="mt-1 divide-y divide-line">
              {g.items.map((s) => {
                const { caps, sequence } = keyCaps(s.keys, mod);
                return (
                  <li key={`${s.keys}-${s.label}`} className="flex items-center gap-3 py-2">
                    <span className="flex-1 text-base text-chalk">{s.label}</span>
                    <span className="flex items-center gap-1">
                      {caps.map((c, i) => (
                        <Fragment key={`${c}-${i}`}>
                          {sequence && i > 0 && (
                            <span className="text-sm text-chalk-2">{S.then}</span>
                          )}
                          <Kbd>{c}</Kbd>
                        </Fragment>
                      ))}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <DialogClose className="mt-4 w-full rounded-ctl border border-line-strong py-2 text-base text-chalk hover:bg-slate-2">
          {S.close}
        </DialogClose>
      </div>
    </Dialog>
  );
}
