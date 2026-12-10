import Link from 'next/link';
import type { LeagueTable as League } from '@/lib/api';
import { TermHint } from '@/components/ui/TermHint';
import { strings } from '@/lib/strings';
import { teamHref } from '@/lib/team-params';
import { signed } from './read';

/**
 * The league table with the one column this product adds: points left on the table (xPts - Pts).
 * Server-rendered and static: sorting by points is the table's meaning, so there is nothing to
 * sort client-side. The sign is printed, so the column reads without colour.
 */
/**
 * Points won minus expected points: positive = over-performance. The arrow and the sign carry the
 * direction; the colour (green over, red under, grey level) only repeats it.
 */
export function PtsVsExpected({ value, digits = 1 }: { value: number; digits?: number }) {
  const level = Math.abs(value) < 0.05;
  const tone = level ? 'text-ink-muted' : value > 0 ? 'text-positive' : 'text-negative';
  const arrow = level ? '' : value > 0 ? '▲' : '▼';
  return (
    <span
      className={tone}
      title={level ? undefined : value > 0 ? strings.teams.over : strings.teams.under}
    >
      <span aria-hidden="true">{arrow}</span> {signed(value, digits)}
    </span>
  );
}

export function LeagueTable({ table }: { table: League }) {
  const C = strings.teams.columns;
  return (
    <div className="overflow-x-auto">
      <table data-testid="league-table" className="w-full text-left text-sm tabular-nums">
        <caption className="sr-only">{strings.teams.leagueTitle}</caption>
        <thead className="text-xs text-ink-muted">
          <tr>
            <th scope="col" className="py-2 pr-3">
              {C.rank}
            </th>
            <th scope="col" className="py-2 pr-3">
              {C.team}
            </th>
            <th scope="col" className="py-2 pr-3 text-right">
              {C.played}
            </th>
            <th scope="col" className="py-2 pr-3 text-right">
              {C.pts}
            </th>
            <th scope="col" className="py-2 pr-3 text-right">
              <TermHint term="xpts">{C.xpts}</TermHint>
            </th>
            <th scope="col" className="py-2 pr-3 text-right" title={strings.teams.leftHint}>
              {C.left}
            </th>
            <th scope="col" className="py-2 pr-3 text-right">
              {C.gd}
            </th>
            <th scope="col" className="py-2 text-right">
              <TermHint term="xgd">{C.xgd}</TermHint>
            </th>
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r) => (
            <tr key={r.team_id} data-testid="team-row" className="border-t border-line">
              <td className="py-2 pr-3 text-ink-muted">{r.rank}</td>
              <td className="py-2 pr-3">
                <Link
                  href={teamHref(r.team_id, { comp: table.comp_season })}
                  className="text-brand-500 hover:underline"
                >
                  {r.name}
                </Link>
              </td>
              <td className="py-2 pr-3 text-right">{r.matches}</td>
              <td className="py-2 pr-3 text-right font-medium">{r.pts}</td>
              <td className="py-2 pr-3 text-right">{r.xpts.toFixed(1)}</td>
              <td className="py-2 pr-3 text-right">
                <PtsVsExpected value={-r.points_left} />
              </td>
              <td className="py-2 pr-3 text-right">{signed(r.gd, 0)}</td>
              <td className="py-2 text-right">{signed(r.xgd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
