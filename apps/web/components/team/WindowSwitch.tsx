import Link from 'next/link';
import { TEAM_WINDOWS, type TeamWindow } from '@/lib/api';
import { strings } from '@/lib/strings';
import { teamHref } from '@/lib/team-params';

/**
 * Which matches the expected-points table lists: the last 5, the last 10 or the season. Plain
 * links, so the choice is a URL. It sits on that table because it changes nothing else, and it
 * returns to the same card on reload.
 */
export function WindowSwitch({
  teamId,
  comp,
  window,
}: {
  teamId: number;
  comp: string;
  window: TeamWindow;
}) {
  return (
    <nav
      aria-label={strings.teams.windowLabel}
      className="flex flex-wrap items-center gap-2 text-sm text-chalk-2"
    >
      <span>{strings.teams.windowLabel}</span>
      {TEAM_WINDOWS.map((w) => (
        <Link
          key={w}
          href={teamHref(teamId, { comp, tab: 'overview', window: w, hash: 'card-xpts_by_match' })}
          aria-current={w === window ? 'true' : undefined}
          className={`rounded-token border px-3 py-1 transition-colors duration-(--dur-1) ${w === window ? 'border-chalk bg-slate-2 font-semibold text-chalk' : 'border-line-strong text-chalk hover:bg-slate-2'}`}
        >
          {strings.teams.windows[w]}
        </Link>
      ))}
    </nav>
  );
}
