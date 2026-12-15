import { beforeEach, describe, expect, it, vi } from 'vitest';
import { strings } from './strings';

const toasts = vi.hoisted(() => ({ notifySuccess: vi.fn(), notifyError: vi.fn() }));
vi.mock('@/components/layout/toasts', () => toasts);

import { copyLink } from './share';

describe('copyLink', () => {
  beforeEach(() => {
    toasts.notifySuccess.mockReset();
    toasts.notifyError.mockReset();
  });

  it('copies the current address and confirms with a toast', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await expect(copyLink()).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith(window.location.href);
    expect(toasts.notifySuccess).toHaveBeenCalledWith(strings.toast.linkCopied);
    expect(toasts.notifyError).not.toHaveBeenCalled();
  });

  it('copies an explicit address', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await copyLink('https://example.test/players/7?comp=2_27');
    expect(writeText).toHaveBeenCalledWith('https://example.test/players/7?comp=2_27');
  });

  it('shows the address in an error toast when the clipboard is blocked', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    await expect(copyLink('https://example.test/x?y=1')).resolves.toBe(false);
    expect(toasts.notifyError).toHaveBeenCalledWith(
      strings.toast.copyFailed('https://example.test/x?y=1'),
    );
    expect(toasts.notifyError.mock.calls[0]?.[0]).toContain('https://example.test/x?y=1');
    expect(toasts.notifySuccess).not.toHaveBeenCalled();
  });

  it('falls back to the error toast when there is no clipboard at all', async () => {
    vi.stubGlobal('navigator', {});
    await expect(copyLink('https://example.test/z')).resolves.toBe(false);
    expect(toasts.notifyError).toHaveBeenCalled();
  });
});
