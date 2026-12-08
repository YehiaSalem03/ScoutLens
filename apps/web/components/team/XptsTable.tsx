import type { Card } from '@scoutlens/shared';
import { strings } from '@/lib/strings';
import { num, signed, str } from './read';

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

/**
 * Per-match points against expected points, for the window the server applied. A flagged drop is
 * marked with a word ("drop") and a tooltip, not only a row tint. Left = xPts - Pts, signed, so a
 * positive number is points the chances were worth but the team did not collect.
 */
export function XptsTable({ card }: { card: Card }) {
  const T = strings.teams.xpts;
  const drops = dropoffNumbers(card);
  const windowKpi = card.kpis[0];
  return (
    <div className="space-y-2">
      {windowKpi && <p className="text-xs text-ink-muted">{T.windowLine(str(windowKpi.label))}</p>}
      <div className="overflow-x-auto">
        <table data-testid="xpts-table" className="w-full text-left text-sm tabular-nums">
          <caption className="sr-only">{T.caption}</caption>
          <thead className="text-xs text-ink-muted">
            <tr>
              <th scope="col" className="py-1 pr-3">#</th>
              <th scope="col" className="py-1 pr-3">{T.opponent}</th>
              <th scope="col" className="py-1 pr-3">{T.result}</th>
              <th scope="col" className="py-1 pr-3 text-right">{T.pts}</th>
              <th scope="col" className="py-1 pr-3 text-right">{T.xpts}</th>
              <th scope="col" className="py-1 text-right">{T.left}</th>
            </tr>
          </thead>
          <tbody>
            {card.rows.map((r, i) => {
              const number = num(r.number);
              const left = num(r.points_left);
              const dropped = number !== null && drops.has(number);
              return (
                <tr key={str(r.match_id, String(i))} className="border-t border-line" data-dropoff={dropped || undefined}>
                  <td className="py-1 pr-3 text-ink-muted">{number ?? ''}</td>
                  <td className="py-1 pr-3">
                    {str(r.opponent)} <span className="text-xs text-ink-muted">({r.home === true ? T.home : T.away})</span>
                  </td>
                  <td className="py-1 pr-3">
                    {num(r.gf) ?? '-'}-{num(r.ga) ?? '-'} <span className="text-xs text-ink-muted">({str(r.result)})</span>
                  </td>
                  <td className="py-1 pr-3 text-right">{num(r.pts) ?? '-'}</td>
                  <td className="py-1 pr-3 text-right">{num(r.xpts)?.toFixed(2) ?? '-'}</td>
                  <td className="py-1 text-right">
                    {left === null ? '-' : signed(left, 2)}
                    {dropped && (
                      <span title={T.dropoff} className="ml-2 rounded border border-warning/60 px-1 text-xs text-warning">
                        {T.dropoffMark}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
