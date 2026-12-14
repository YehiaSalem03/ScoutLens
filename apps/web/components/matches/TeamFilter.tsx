'use client';

import { parseAsInteger, useQueryState } from 'nuqs';
import { Select } from '@/components/ui/Input';
import { strings } from '@/lib/strings';

/**
 * The team filter, kept in `?team=`. It is the only client part of the Matches list: changing it
 * asks the server for the page again, so the strips themselves stay out of the browser bundle.
 */
export function TeamFilter({ teams }: { teams: readonly { team_id: number; name: string }[] }) {
  const [team, setTeam] = useQueryState('team', parseAsInteger.withOptions({ shallow: false }));
  return (
    <label className="flex items-center gap-2 text-base text-chalk-2">
      {strings.matches.teamFilter}
      <Select
        value={team ?? ''}
        onChange={(e) => void setTeam(e.target.value === '' ? null : Number(e.target.value))}
      >
        <option value="">{strings.matches.allTeams}</option>
        {teams.map((t) => (
          <option key={t.team_id} value={t.team_id}>
            {t.name}
          </option>
        ))}
      </Select>
    </label>
  );
}
