import Link from 'next/link';
import { strings } from '@/lib/strings';
import { TEAM_TABS, teamHref, type TeamTab } from '@/lib/team-params';

/**
 * Tab navigation as plain links: each choice is a different URL the server renders, so
 * back/forward, sharing and reload all keep the view. `aria-current` marks the active one, drawn
 * as a handle-yellow underline. The match window is not here: it sits on the table it controls.
 */
export function TeamTabs({ teamId, comp, tab }: { teamId: number; comp: string; tab: TeamTab }) {
  return (
    <nav
      aria-label={strings.teams.tabsLabel}
      className="flex flex-wrap gap-1 border-b-2 border-line"
    >
      {TEAM_TABS.map((t) => (
        <Link
          key={t}
          href={teamHref(teamId, { comp, tab: t })}
          aria-current={t === tab ? 'page' : undefined}
          className={`-mb-0.5 border-b-2 px-3 py-2 text-base transition-colors duration-(--dur-1) ${t === tab ? 'border-[var(--handle)] font-semibold text-chalk' : 'border-transparent text-chalk-2 hover:text-chalk'}`}
        >
          {strings.teams.tabs[t]}
        </Link>
      ))}
    </nav>
  );
}
