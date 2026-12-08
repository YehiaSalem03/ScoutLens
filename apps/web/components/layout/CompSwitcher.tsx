'use client';

import { parseAsString, useQueryState } from 'nuqs';
import { Select } from '@/components/ui/Input';
import type { Meta } from '@/lib/api';
import { compLabel } from '@/lib/format';
import { strings } from '@/lib/strings';

/**
 * Competition-season switcher. The choice lives in the URL (`?comp=`), so every screen's server
 * shell can read it and a pasted link reproduces the view. `shallow: false` makes server
 * components re-render with the new value.
 */
export function CompSwitcher({ competitions }: { competitions: Meta['competitions'] }) {
  const [comp, setComp] = useQueryState('comp', parseAsString.withOptions({ shallow: false }));
  // One competition loaded: there is nothing to switch, so show it as a label, not a dead control.
  const only = competitions.length === 1 ? competitions[0] : undefined;
  if (only) {
    return (
      <p className="truncate text-sm text-ink-muted" title={strings.shell.competitionStatic}>
        {compLabel(only.comp_season, competitions)}
      </p>
    );
  }
  return (
    <label className="flex items-center gap-2 text-sm text-ink-muted">
      <span className="sr-only">{strings.shell.compSwitcherLabel}</span>
      <Select
        aria-label={strings.shell.compSwitcherLabel}
        value={comp ?? ''}
        onChange={(e) => void setComp(e.target.value || null)}
        className="py-1.5"
      >
        <option value="">{strings.shell.allCompetitions}</option>
        {competitions.map((c) => (
          <option key={c.comp_season} value={c.comp_season}>
            {c.competition} {c.season}
          </option>
        ))}
      </Select>
    </label>
  );
}
