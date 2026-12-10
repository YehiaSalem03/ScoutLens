import Link from 'next/link';
import type { TeamWindow } from '@/lib/api';
import { TEAM_WINDOWS } from '@/lib/api';
import { strings } from '@/lib/strings';
import { TEAM_TABS, teamHref, type TeamTab } from '@/lib/team-params';

/**
 * Tab and window navigation as plain links: each choice is a different URL the server renders, so
 * back/forward, sharing and reload all keep the view. `aria-current` marks the active one.
 */
export function TeamTabs({
  teamId,
  comp,
  tab,
  window,
}: {
  teamId: number;
  comp: string;
  tab: TeamTab;
  window: TeamWindow;
}) {
  return (
    <div className="space-y-3">
      <nav
        aria-label={strings.teams.tabsLabel}
        className="flex flex-wrap gap-1 border-b border-line"
      >
        {TEAM_TABS.map((t) => (
          <Link
            key={t}
            href={teamHref(teamId, { comp, tab: t, window })}
            aria-current={t === tab ? 'page' : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${t === tab ? 'border-brand-500 text-ink' : 'border-transparent text-ink-muted hover:text-ink'}`}
          >
            {strings.teams.tabs[t]}
          </Link>
        ))}
      </nav>
      {tab === 'overview' && (
        <nav
          aria-label={strings.teams.windowLabel}
          className="flex flex-wrap items-center gap-2 text-xs text-ink-muted"
        >
          <span>{strings.teams.windowLabel}</span>
          {TEAM_WINDOWS.map((w) => (
            <Link
              key={w}
              href={teamHref(teamId, { comp, tab, window: w })}
              aria-current={w === window ? 'true' : undefined}
              className={`rounded border px-2 py-1 ${w === window ? 'border-brand-500 text-ink' : 'border-line hover:bg-surface-raised'}`}
            >
              {strings.teams.windows[w]}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
