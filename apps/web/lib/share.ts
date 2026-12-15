import { notifyError, notifySuccess } from '@/components/layout/toasts';
import { strings } from './strings';

/**
 * Copies a page link and says what happened. The Copy link button and the command palette both
 * call this, so the wording and the failure path stay the same. When the browser blocks the
 * clipboard the error toast carries the address so it can still be copied by hand.
 */
export async function copyLink(url?: string): Promise<boolean> {
  const link = url ?? window.location.href;
  try {
    await navigator.clipboard.writeText(link);
    notifySuccess(strings.toast.linkCopied);
    return true;
  } catch {
    notifyError(strings.toast.copyFailed(link));
    return false;
  }
}
