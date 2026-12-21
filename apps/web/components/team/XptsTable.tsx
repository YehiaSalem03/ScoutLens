'use client';

import type { Card } from '@scoutlens/shared';
import { Badge } from '@/components/ui/Badge';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { strings } from '@/lib/strings';
import { PtsVsExpected } from './LeagueTable';
import { num, str } from './read';
import { ResultChip } from './ResultChip';

/** Match numbers the API flagged as a sharp fall in expected points (`meta.dropoffs[].label` is `#n`). */
export function dropoffNumbers(card: Card): Set<number> {
  const raw = card.meta['dropoffs'];
  const out = new Set<number>();
  if (!Array.isArray(raw)) return out;
  for (const f of raw as Record<string, unknown>[]) {
    const m = /^#(\d+)$/.exec(str(f?.label));
    if (m) out.add(Number(m[1]));
  }
  return out;
}

type Row = Card['rows'][number];

/**
 * Per-match points against expected points, for the window the server applied. A flagged drop is
 * marked with a word ("drop") and a tooltip, not only a row tint. Left = xPts - Pts, signed, so a
 * positive number is points the chances were worth but the team did not collect.
 */
export function XptsTable({ card }: { card: Card }) {
  const T = strings.teams.xpts;
  const drops = dropoffNumbers(card);
  const windowKpi = card.kpis[0];
  const isDrop = (r: Row) => {
    const n = num(r.number);
    return n !== null && drops.has(n);
  };
  const columns: Column<Row>[] = [
    {
      key: 'number',
      header: '#',
      cell: (r) => <span className="text-chalk-2">{num(r.number) ?? ''}</span>,
      className: 'w-10',
    },
    {
      key: 'opponent',
      header: T.opponent,
      cell: (r) => (
        <>
          {str(r.opponent)}{' '}
          <span className="text-sm text-chalk-2">({r.home === true ? T.home : T.away})</span>
        </>
      ),
    },
    {
      key: 'result',
      header: T.result,
      cell: (r) => (
        <>
          <ResultChip result={str(r.result)} index={card.rows.indexOf(r)} />
          {num(r.gf) ?? '-'}-{num(r.ga) ?? '-'} <span className="sr-only">({str(r.result)})</span>
        </>
      ),
    },
    { key: 'pts', header: T.pts, align: 'right', cell: (r) => num(r.pts) ?? '-' },
    {
      key: 'xpts',
      header: T.xpts,
      term: 'xpts',
      align: 'right',
      cell: (r) => num(r.xpts)?.toFixed(2) ?? '-',
    },
    {
      key: 'left',
      header: T.left,
      align: 'right',
      cell: (r) => {
        const left = num(r.points_left);
        // The API's points_left is xPts - Pts; the product reads Pts - xPts (positive = over-performance).
        return (
          <>
            {left === null ? '-' : <PtsVsExpected value={-left} digits={2} />}
            {isDrop(r) && (
              <Badge tone="warning" className="ml-2" title={T.dropoff}>
                {T.dropoffMark}
              </Badge>
            )}
          </>
        );
      },
    },
  ];
  return (
    <div className="space-y-2">
      {windowKpi && (
        <p className="text-sm text-chalk-2">
          {T.windowLine(
            /\(([^)]*)\)/.exec(str(windowKpi.label))?.[1] ?? '',
            -(num(windowKpi.value) ?? 0),
          )}
        </p>
      )}
      <DataTable
        testId="xpts-table"
        caption={T.caption}
        columns={columns}
        rows={card.rows}
        rowKey={(r) => str(r.match_id, String(num(r.number)))}
        rowAttrs={(r) => (isDrop(r) ? { 'data-dropoff': true } : {})}
      />
    </div>
  );
}
