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
        className="rounded-token border border-dashed border-line-strong px-2 py-0.5 text-sm text-chalk-2"
      >
        {strings.similar.roleUnassigned}
      </span>
    );
  }
  return (
    <span className="rounded-token border border-line bg-slate-2 px-2 py-0.5 text-sm text-chalk">
      {label}
    </span>
  );
}
