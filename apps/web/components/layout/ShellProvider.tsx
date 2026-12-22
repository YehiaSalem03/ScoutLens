'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  CommandPaletteLoader,
  onDemand,
  useOnDemand,
} from '@/components/search/CommandPaletteLoader';
import { installShortcuts, registerShortcut } from '@/lib/shortcuts';
import { strings } from '@/lib/strings';
import { NAV } from './nav-items';

const loadSheet = onDemand(() => import('./ShortcutSheet'));
const sheetComponent = () => loadSheet().then((m) => m.ShortcutSheet);

interface ShellApi {
  openSearch: () => void;
  openShortcuts: () => void;
}

const ShellContext = createContext<ShellApi>({
  openSearch: () => undefined,
  openShortcuts: () => undefined,
});

export function useShell(): ShellApi {
  return useContext(ShellContext);
}

/**
 * Owns the shell's overlays (the palette and the shortcut sheet) and registers the global
 * shortcuts, so the top bar, the keyboard and the palette's actions all open the same things.
 */
export function ShellProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const ShortcutSheet = useOnDemand(helpOpen, setHelpOpen, sheetComponent);

  useEffect(() => {
    const S = strings.shortcuts;
    const stop = installShortcuts();
    const offs = [
      registerShortcut({ keys: 'mod+k', label: S.search, run: () => setSearchOpen((v) => !v) }),
      registerShortcut({ keys: '/', label: S.search, run: () => setSearchOpen(true) }),
      ...NAV.map((item) =>
        registerShortcut({
          keys: item.keys,
          label: `${S.goPrefix} ${item.label}`,
          run: () => router.push(item.href),
        }),
      ),
      registerShortcut({ keys: '?', label: S.showHelp, run: () => setHelpOpen(true) }),
    ];
    return () => {
      offs.forEach((off) => off());
      stop();
    };
  }, [router]);

  const api = useMemo<ShellApi>(
    () => ({ openSearch: () => setSearchOpen(true), openShortcuts: () => setHelpOpen(true) }),
    [],
  );
  return (
    <ShellContext.Provider value={api}>
      {children}
      <CommandPaletteLoader
        open={searchOpen}
        onOpenChange={setSearchOpen}
        onShowShortcuts={() => setHelpOpen(true)}
      />
      {ShortcutSheet && <ShortcutSheet open={helpOpen} onOpenChange={setHelpOpen} />}
    </ShellContext.Provider>
  );
}
