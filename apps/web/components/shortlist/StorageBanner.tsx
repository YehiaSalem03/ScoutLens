import { strings } from '@/lib/strings';

/** Tells the user when their data is not being saved; silence here would be a lie. */
export function StorageBanner({
  persistent,
  loadWarning,
}: {
  persistent: boolean;
  loadWarning: string | null;
}) {
  if (persistent && !loadWarning) return null;
  return (
    <div
      role="alert"
      data-testid="storage-banner"
      className="space-y-1 rounded-md border border-warning/60 p-3 text-sm text-warning"
    >
      {!persistent && <p>{strings.shortlist.storage.memoryOnly}</p>}
      {loadWarning && <p>{strings.shortlist.storage.unreadable}</p>}
    </div>
  );
}
