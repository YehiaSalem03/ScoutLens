import { useEffect, useRef, useSyncExternalStore } from 'react';

/**
 * The keyboard shortcut registry. Anything can register a shortcut (the shell registers the global
 * ones, a profile registers `s`); the `?` sheet and the palette read the same list, so what is
 * announced is always what works.
 *
 * `keys` is one key (`/`, `?`, `s`), a modifier combo (`mod+k`: Ctrl or Command) or a two-key
 * sequence separated by a space (`g p`). Plain keys are ignored while typing in a field or while a
 * modal dialog is open; `mod+` combos always work.
 */
export type ShortcutScope = 'global' | 'profile';

export interface Shortcut {
  keys: string;
  label: string;
  run: () => void;
  scope?: ShortcutScope;
}

/** How long a sequence waits for its second key. */
const SEQUENCE_MS = 1000;
const MODAL_SELECTOR = '[data-scoutlens-modal][data-state="open"]';

const registry: Shortcut[] = [];
const listeners = new Set<() => void>();
let snapshot: readonly Shortcut[] = [];

function publish(): void {
  snapshot = [...registry];
  listeners.forEach((l) => l());
}

/** Adds a shortcut and returns the function that removes it. The latest registration of a key wins. */
export function registerShortcut(shortcut: Shortcut): () => void {
  registry.push(shortcut);
  publish();
  return () => {
    const i = registry.indexOf(shortcut);
    if (i >= 0) registry.splice(i, 1);
    publish();
  };
}

export function listShortcuts(): readonly Shortcut[] {
  return snapshot;
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

/** The live list, for the `?` sheet and the palette. */
export function useShortcuts(): readonly Shortcut[] {
  return useSyncExternalStore(subscribe, listShortcuts, listShortcuts);
}

/** Registers a shortcut while the component is mounted; `run` may change between renders. */
export function useShortcut(shortcut: Shortcut): void {
  const run = useRef(shortcut.run);
  run.current = shortcut.run;
  const { keys, label, scope } = shortcut;
  useEffect(
    () =>
      registerShortcut({
        keys,
        label,
        ...(scope ? { scope } : {}),
        run: () => run.current(),
      }),
    [keys, label, scope],
  );
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  );
}

function isMod(e: KeyboardEvent): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey;
}

function comboMatches(token: string, e: KeyboardEvent): boolean {
  if (token.startsWith('mod+')) return isMod(e) && e.key.toLowerCase() === token.slice(4);
  return !e.ctrlKey && !e.metaKey && !e.altKey && e.key === token;
}

let pending: string[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

function resetPending(): void {
  pending = [];
  if (timer) clearTimeout(timer);
  timer = undefined;
}

/** Handles one keydown. Returns true when it ran a shortcut (or is waiting for a sequence's second key). */
export function handleShortcutKey(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.repeat || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key))
    return false;
  const combo = isMod(e);
  if (!combo && (isEditable(e.target) || document.querySelector(MODAL_SELECTOR))) {
    resetPending();
    return false;
  }
  // The latest registration wins, so search from the end.
  const live = [...registry].reverse();
  if (combo) {
    const hit = live.find((s) => comboMatches(s.keys, e));
    if (!hit) return false;
    e.preventDefault();
    hit.run();
    return true;
  }
  const step = (typed: string[]): boolean => {
    const exact = live.find((s) => {
      const t = s.keys.split(' ');
      return t.length === typed.length && t.every((tok, i) => tok === typed[i]);
    });
    if (exact) {
      resetPending();
      e.preventDefault();
      exact.run();
      return true;
    }
    const more = live.some((s) => {
      const t = s.keys.split(' ');
      return t.length > typed.length && typed.every((tok, i) => tok === t[i]);
    });
    if (!more) return false;
    pending = typed;
    if (timer) clearTimeout(timer);
    timer = setTimeout(resetPending, SEQUENCE_MS);
    return true;
  };
  // `e.key` can only be a plain token here (no ctrl, meta or alt held).
  if (pending.length > 0 && step([...pending, e.key])) return true;
  resetPending();
  return step([e.key]);
}

/** Starts listening on the document; returns the function that stops. */
export function installShortcuts(): () => void {
  document.addEventListener('keydown', handleShortcutKey);
  return () => {
    document.removeEventListener('keydown', handleShortcutKey);
    resetPending();
  };
}

/** Key caps for display: `mod+k` becomes `["Ctrl", "K"]` (or Command), `g p` becomes `["G", "P"]`. */
export function keyCaps(keys: string, modLabel: string): { caps: string[]; sequence: boolean } {
  const sequence = keys.includes(' ') && !keys.startsWith('mod+');
  const caps = keys
    .split(sequence ? ' ' : '+')
    .map((k) => (k === 'mod' ? modLabel : k.length === 1 ? k.toUpperCase() : k));
  return { caps, sequence };
}

const MAC = /Mac|iPhone|iPad/;
function macClient(): string {
  return MAC.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl';
}

/** "Ctrl" or "⌘" for this machine; "Ctrl" on the server and during hydration. */
export function useModLabel(): string {
  return useSyncExternalStore(
    () => () => undefined,
    macClient,
    () => 'Ctrl',
  );
}
