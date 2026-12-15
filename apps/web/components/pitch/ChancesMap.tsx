'use client';

import { useId, useState } from 'react';
import { TUNABLES } from '@scoutlens/shared';
import { CHART_NEUTRAL, seriesColor } from '@/lib/chart-theme';
import { strings } from '@/lib/strings';
import type { Orientation } from './coords';
import { useMarks } from './marks';
import { Pitch, usePitch } from './Pitch';
import { readChances, type ChancePoint } from './parse';
import { ShapeMark } from './shapes';
import { Term } from '@/components/ui/Term';

const MIN_RADIUS = 0.9;
const RADIUS_AT_ONE_XG = 4;
const LINE_WIDTH = { assist: 0.8, keyPass: 0.4 } as const;
const HIT_WIDTH = 3;

const ASSIST_COLOR = seriesColor(0);
const KEY_PASS_COLOR = CHART_NEUTRAL.axis;

function chanceRadius(xg: number | null): number {
  return Math.max(MIN_RADIUS, Math.sqrt(Math.max(0, xg ?? 0)) * RADIUS_AT_ONE_XG);
}

export interface ChanceTotals {
  keyPasses: number;
  assists: number;
  xa: number;
  bigChances: number;
}

/** Totals over the rows shown: every chance is a key pass, an assist is a key pass that became a goal. */
export function chanceTotals(chances: readonly ChancePoint[]): ChanceTotals {
  return {
    keyPasses: chances.length,
    assists: chances.filter((c) => c.assist).length,
    xa: chances.reduce((sum, c) => sum + (c.xg ?? 0), 0),
    bigChances: chances.filter((c) => c.big).length,
  };
}

function Marks({
  chances,
  markerId,
  markProps,
}: {
  chances: ChancePoint[];
  markerId: string;
  markProps: ReturnType<typeof useMarks>['markProps'];
}) {
  const { project } = usePitch();
  return (
    <g>
      <defs>
        <marker
          id={markerId}
          viewBox="0 0 6 6"
          refX="5"
          refY="3"
          markerWidth="3.2"
          markerHeight="3.2"
          orient="auto-start-reverse"
        >
          <path d="M0 0L6 3L0 6Z" fill="context-stroke" />
        </marker>
      </defs>
      {chances.map((c, i) => {
        const a = project(c.x, c.y);
        const b = project(c.endX, c.endY);
        const r = chanceRadius(c.xg);
        const color = c.assist ? ASSIST_COLOR : KEY_PASS_COLOR;
        // The arrow stops at the edge of the shot marker so its head is never hidden under it.
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const tip = { x: b.x - ((b.x - a.x) / len) * r, y: b.y - ((b.y - a.y) / len) * r };
        const text = strings.pitch.chances.tooltip({
          minute: c.minute,
          xg: c.xg,
          assist: c.assist,
          big: c.big,
        });
        return (
          <g
            key={c.id}
            data-assist={c.assist}
            data-big={c.big}
            className="outline-none"
            {...markProps(i, b, text)}
          >
            <line
              x1={a.x}
              y1={a.y}
              x2={tip.x}
              y2={tip.y}
              stroke={color}
              strokeWidth={c.assist ? LINE_WIDTH.assist : LINE_WIDTH.keyPass}
              strokeOpacity={c.assist ? 1 : 0.7}
              markerEnd={`url(#${markerId})`}
            />
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="transparent"
              strokeWidth={HIT_WIDTH}
            />
            <ShapeMark
              shape="circle"
              cx={b.x}
              cy={b.y}
              r={r}
              fill={c.assist ? color : 'none'}
              fillOpacity={0.85}
              stroke={c.assist ? CHART_NEUTRAL.ink : color}
              strokeWidth={c.big ? 0.8 : 0.35}
            />
          </g>
        );
      })}
    </g>
  );
}

/**
 * Chances created: every pass of the player that led to a shot. Filled markers are assists, an
 * outline is a key pass that did not become a goal; the marker area follows the shot's xG. The
 * two filters narrow the map and the totals below it follow what is drawn.
 */
export function ChancesMap({
  rows,
  orientation = 'horizontal',
}: {
  rows: readonly Record<string, unknown>[];
  orientation?: Orientation;
}) {
  const all = readChances(rows);
  const [assistsOnly, setAssistsOnly] = useState(false);
  const [bigOnly, setBigOnly] = useState(false);
  const chances = all.filter((c) => (!assistsOnly || c.assist) && (!bigOnly || c.big));
  const totals = chanceTotals(chances);
  const { tip, markProps, svgProps } = useMarks();
  const markerId = `chance-arrow-${useId().replace(/:/g, '')}`;
  const T = strings.pitch.chances;
  const label = T.label(totals.keyPasses, totals.assists, totals.xa);
  const d = strings.pitch.dataTable;
  return (
    <figure className="space-y-2">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={assistsOnly}
            onChange={(e) => setAssistsOnly(e.target.checked)}
          />
          {T.assistsOnly}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={bigOnly} onChange={(e) => setBigOnly(e.target.checked)} />
          {T.bigOnly}
        </label>
      </div>
      <Pitch label={label} orientation={orientation} tip={tip} svgProps={svgProps}>
        <Marks chances={chances} markerId={markerId} markProps={markProps} />
      </Pitch>
      {chances.length === 0 && <p className="text-sm text-chalk-2">{T.empty}</p>}
      <dl
        data-testid="chance-totals"
        className="flex flex-wrap gap-x-6 gap-y-1 text-sm"
        aria-label={T.totalsLabel}
      >
        <div>
          <dt className="inline text-chalk-2">
            <Term id="key_pass">{T.keyPasses}</Term>:{' '}
          </dt>
          <dd className="inline tabular-nums">{totals.keyPasses}</dd>
        </div>
        <div>
          <dt className="inline text-chalk-2">{T.assists}: </dt>
          <dd className="inline tabular-nums">{totals.assists}</dd>
        </div>
        <div>
          <dt className="inline text-chalk-2">
            <Term id="xa">{T.xa}</Term>:{' '}
          </dt>
          <dd className="inline tabular-nums">{totals.xa.toFixed(2)}</dd>
        </div>
        <div>
          <dt className="inline text-chalk-2">
            <Term id="big_chance">{T.bigChances}</Term>:{' '}
          </dt>
          <dd className="inline tabular-nums">{totals.bigChances}</dd>
        </div>
      </dl>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-chalk-2">
        <span style={{ color: ASSIST_COLOR }}>● {T.legendAssist}</span>
        <span style={{ color: CHART_NEUTRAL.axis }}>○ {T.legendKeyPass}</span>
        <span>{T.sizeNote}</span>
        <span>{T.bigNote(TUNABLES.match.bigChanceXg.value)}</span>
        <span>{strings.pitch.attackDirection}: →</span>
      </figcaption>
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{d.minute}</th>
              <th scope="col">{d.outcome}</th>
              <th scope="col">{d.xg}</th>
            </tr>
          </thead>
          <tbody>
            {chances.map((c) => (
              <tr key={c.id}>
                <td>{c.minute}</td>
                <td>{c.assist ? T.assists : T.keyPasses}</td>
                <td>{c.xg === null ? strings.profile.notAvailable : c.xg.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
