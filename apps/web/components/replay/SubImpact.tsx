import type { SubImpact as Sub } from '@/lib/api';
import { strings } from '@/lib/strings';
import { useScrollRegion } from '@/lib/use-scroll-region';
import { Term } from '@/components/ui/Term';
import { ReplayAsk } from './ReplayAsk';

const R = strings.replay;

/**
 * Per-90 figures before and after each substitution, over equal-length windows (the API's rule:
 * comparing 60 minutes before with 20 after would credit the substitute for the game state). A
 * change with less than 10 minutes either side shows its reason instead of numbers.
 */
export function SubImpactPanel({
  subs,
  names,
  teamNames,
}: {
  subs: readonly Sub[];
  names: ReadonlyMap<number, string>;
  teamNames: Record<'home' | 'away', string>;
}) {
  const scrollRegion = useScrollRegion(R.subTitle);
  return (
    <section aria-labelledby="sub-title" className="space-y-2">
      <div>
        <div className="flex items-center justify-between gap-2">
          <h2 id="sub-title" className="text-lg">
            {R.subTitle}
          </h2>
          <ReplayAsk cardId="replay_subs" title={R.subTitle} />
        </div>
        <p className="text-sm text-chalk-2">{R.subIntro}</p>
      </div>
      {subs.length === 0 ? (
        <p className="text-sm text-chalk-2">{R.subNone}</p>
      ) : (
        <div {...scrollRegion} className="overflow-x-auto">
          <table data-testid="sub-impact" className="w-full text-left text-sm tabular-nums">
            <caption className="sr-only">{R.subTitle}</caption>
            <thead className="text-sm text-chalk-2">
              <tr>
                <th scope="col" className="py-1 pr-3">
                  {R.subColumns.minute}
                </th>
                <th scope="col" className="py-1 pr-3">
                  {R.subColumns.team}
                </th>
                <th scope="col" className="py-1 pr-3">
                  {R.subColumns.change}
                </th>
                <th scope="col" className="py-1 pr-3">
                  {R.subColumns.window}
                </th>
                <th scope="col" className="py-1 pr-3 text-right">
                  <Term id="xg">{R.subColumns.xgFor}</Term>
                </th>
                <th scope="col" className="py-1 pr-3 text-right">
                  <Term id="xg">{R.subColumns.xgAgainst}</Term>
                </th>
                <th scope="col" className="py-1 text-right">
                  <Term id="xt">{R.subColumns.xt}</Term>
                </th>
              </tr>
            </thead>
            <tbody>
              {subs.map((s) => {
                const off = names.get(s.player_off) ?? `Player ${s.player_off}`;
                const on = names.get(s.player_on) ?? `Player ${s.player_on}`;
                return (
                  <tr
                    key={`${s.t_ms}-${s.player_on}`}
                    className="border-t border-line"
                    data-available={s.available}
                  >
                    <td className="py-1 pr-3">{s.minute}'</td>
                    <td className="py-1 pr-3">{teamNames[s.side]}</td>
                    <td className="py-1 pr-3">{R.subChange(off, on)}</td>
                    {s.available && s.before && s.after && s.window_minutes !== null ? (
                      <>
                        <td className="py-1 pr-3">{R.subWindow(s.window_minutes)}</td>
                        <td className="py-1 pr-3 text-right">
                          {R.subFigure(s.before.xg_for, s.after.xg_for)}
                        </td>
                        <td className="py-1 pr-3 text-right">
                          {R.subFigure(s.before.xg_against, s.after.xg_against)}
                        </td>
                        <td className="py-1 text-right">
                          {R.subFigure(s.before.xt_for, s.after.xt_for)}
                        </td>
                      </>
                    ) : (
                      <td colSpan={4} className="py-1 text-chalk-2">
                        {R.subUnavailable}
                        {s.reason ? `: ${s.reason}` : ''}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
