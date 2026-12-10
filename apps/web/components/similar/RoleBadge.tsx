import { strings } from '@/lib/strings';

/**
 * A player's role (written by a person from the cluster centroid, docs/roles-validation.md).
 * A player without one gets a muted badge with the reason in its title, not a blank.
 */
export function RoleBadge({ label }: { label: string | null }) {
  if (!label) {
    return (
      <span
        title={strings.similar.roleUnassignedHint}
        className="rounded-full border border-dashed border-line px-2 py-0.5 text-xs text-ink-muted"
      >
        {strings.similar.roleUnassigned}
      </span>
    );
  }
  return (
    <span className="rounded-full border border-line bg-surface-raised px-2 py-0.5 text-xs">
      {label}
    </span>
  );
}
