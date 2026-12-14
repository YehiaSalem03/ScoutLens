import Link from 'next/link';
import type { LeagueTable as League } from '@/lib/api';
import { TermHint } from '@/components/ui/TermHint';
import { strings } from '@/lib/strings';
import { teamHref } from '@/lib/team-params';
import { DivergingBar } from './DivergingBar';
import { signed } from './read';

/**
 * Points won minus expected points: positive = over-performance. The arrow and the sign carry the
 * direction, so the figure reads without colour.
 */
export function PtsVsExpected({ value, digits = 1 }: { value: number; digits?: number }) {
  const level = Math.abs(value) < 0.05;
  const arrow = level ? '' : value > 0 ? '▲' : '▼';
  return (
    <span
      className={level ? 'text-chalk-2' : 'text-chalk'}
      title={level ? undefined : value > 0 ? strings.teams.over : strings.teams.under}
    >
      <span aria-hidden="true">{arrow}</span> {signed(value, digits)}
    </span>
  );
}

/**
 * The league table with the one column this product adds: points won minus expected points, drawn
 * as a bar that grows from a neutral midpoint on one shared scale. Server-rendered and static:
 * sorting by points is the table's meaning, so there is nothing to sort client-side.
 */
export function LeagueTable({ table }: { table: League }) {
  const C = strings.teams.columns;
  const max = Math.max(0, ...table.rows.map((r) => Math.abs(r.points_left)));
  return (
    <div className="overflow-x-auto">
      <table data-testid="league-table" className="w-full text-left text-base tabular-nums">
        <caption className="sr-only">{strings.teams.leagueTitle}</caption>
        <thead className="text-sm text-chalk-2">
          <tr className="border-b-2 border-line">
            <th scope="col" className="py-2 pr-3 font-medium">
              {C.rank}
            </th>
            <th scope="col" className="py-2 pr-3 font-medium">
              {C.team}
            </th>
            <th scope="col" className="py-2 pr-3 text-right font-medium max-sm:hidden">
              {C.played}
            </th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">
              {C.pts}
            </th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">
              <TermHint term="xpts">{C.xpts}</TermHint>
            </th>
            <th
              scope="col"
              className="py-2 pr-3 font-medium"
              title={strings.teams.leftHint}
              colSpan={2}
            >
              {C.left}
            </th>
            <th scope="col" className="py-2 pr-3 text-right font-medium max-sm:hidden">
              {C.gd}
            </th>
            <th scope="col" className="py-2 text-right font-medium max-sm:hidden">
              <TermHint term="xgd">{C.xgd}</TermHint>
            </th>
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r) => (
            <tr key={r.team_id} data-testid="team-row" className="border-t border-line">
              <td className="py-2 pr-3 text-chalk-2">{r.rank}</td>
              <td className="py-2 pr-3">
                <Link
                  href={teamHref(r.team_id, { comp: table.comp_season })}
                  className="font-semibold text-chalk hover:underline"
                >
                  {r.name}
                </Link>
              </td>
              <td className="py-2 pr-3 text-right max-sm:hidden">{r.matches}</td>
              <td className="py-2 pr-3 text-right font-semibold">{r.pts}</td>
              <td className="py-2 pr-3 text-right">{r.xpts.toFixed(1)}</td>
              <td className="w-20 whitespace-nowrap py-2 pr-2 text-right">
                <PtsVsExpected value={-r.points_left} />
              </td>
              <td className="w-40 py-2 pr-3 max-sm:w-24">
                <DivergingBar value={-r.points_left} max={max} />
                <span className="sr-only">{strings.teams.divergeLabel(-r.points_left)}</span>
              </td>
              <td className="py-2 pr-3 text-right max-sm:hidden">{signed(r.gd, 0)}</td>
              <td className="py-2 text-right max-sm:hidden">{signed(r.xgd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
