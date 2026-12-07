'use client';

import { parseAsString, useQueryState } from 'nuqs';
import type { Meta } from '@/lib/api';
import { strings } from '@/lib/strings';

/**
 * Competition-season switcher. The choice lives in the URL (`?comp=`), so every screen's server
 * shell can read it and a pasted link reproduces the view. `shallow: false` makes server
 * components re-render with the new value.
 */
export function CompSwitcher({ competitions }: { competitions: Meta['competitions'] }) {
  const [comp, setComp] = useQueryState('comp', parseAsString.withOptions({ shallow: false }));
  return (
    <label className="flex items-center gap-2 text-sm text-ink-muted">
      <span className="sr-only">{strings.shell.compSwitcherLabel}</span>
      <select
        aria-label={strings.shell.compSwitcherLabel}
        value={comp ?? ''}
        onChange={(e) => void setComp(e.target.value || null)}
        className="rounded-md border border-line bg-surface px-2 py-1.5 text-ink"
      >
        <option value="">{strings.shell.allCompetitions}</option>
        {competitions.map((c) => (
          <option key={c.comp_season} value={c.comp_season}>
            {c.competition} {c.season}
          </option>
        ))}
      </select>
    </label>
  );
}
