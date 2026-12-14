import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  handleShortcutKey,
  installShortcuts,
  keyCaps,
  listShortcuts,
  registerShortcut,
} from './shortcuts';

function press(key: string, init: KeyboardEventInit = {}, target: Element = document.body) {
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
  );
}

let stop: (() => void) | undefined;
afterEach(() => {
  stop?.();
  stop = undefined;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('shortcut registry', () => {
  it('runs a single key and stops after it is unregistered', () => {
    stop = installShortcuts();
    const run = vi.fn();
    const off = registerShortcut({ keys: '?', label: 'Show shortcuts', run });
    press('?');
    expect(run).toHaveBeenCalledTimes(1);
    expect(listShortcuts()).toHaveLength(1);
    off();
    press('?');
    expect(run).toHaveBeenCalledTimes(1);
    expect(listShortcuts()).toHaveLength(0);
  });

  it('ignores plain keys typed into a field but not Ctrl+K', () => {
    stop = installShortcuts();
    const slash = vi.fn();
    const search = vi.fn();
    const offs = [
      registerShortcut({ keys: '/', label: 'Search', run: slash }),
      registerShortcut({ keys: 'mod+k', label: 'Search', run: search }),
    ];
    const input = document.createElement('input');
    document.body.append(input);
    press('/', {}, input);
    expect(slash).not.toHaveBeenCalled();
    press('k', { ctrlKey: true }, input);
    expect(search).toHaveBeenCalledTimes(1);
    press('/');
    expect(slash).toHaveBeenCalledTimes(1);
    offs.forEach((o) => o());
  });

  it('ignores plain keys while a modal dialog is open', () => {
    stop = installShortcuts();
    const run = vi.fn();
    const off = registerShortcut({ keys: 's', label: 'Shortlist', run });
    const modal = document.createElement('div');
    modal.setAttribute('data-scoutlens-modal', '');
    modal.setAttribute('data-state', 'open');
    document.body.append(modal);
    press('s');
    expect(run).not.toHaveBeenCalled();
    modal.remove();
    press('s');
    expect(run).toHaveBeenCalledTimes(1);
    off();
  });

  it('runs a two-key sequence, and drops it when the second key is late', () => {
    vi.useFakeTimers();
    stop = installShortcuts();
    const run = vi.fn();
    const off = registerShortcut({ keys: 'g t', label: 'Go to Teams', run });
    press('g');
    press('t');
    expect(run).toHaveBeenCalledTimes(1);
    press('g');
    vi.advanceTimersByTime(1500);
    press('t');
    expect(run).toHaveBeenCalledTimes(1);
    off();
  });

  it('lets the latest registration of a key win', () => {
    stop = installShortcuts();
    const first = vi.fn();
    const second = vi.fn();
    const a = registerShortcut({ keys: 's', label: 'a', run: first });
    const b = registerShortcut({ keys: 's', label: 'b', run: second });
    expect(handleShortcutKey(new KeyboardEvent('keydown', { key: 's' }))).toBe(true);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    a();
    b();
  });

  it('describes keys as caps', () => {
    expect(keyCaps('mod+k', 'Ctrl')).toEqual({ caps: ['Ctrl', 'K'], sequence: false });
    expect(keyCaps('g p', 'Ctrl')).toEqual({ caps: ['G', 'P'], sequence: true });
    expect(keyCaps('?', '⌘')).toEqual({ caps: ['?'], sequence: false });
  });
});
