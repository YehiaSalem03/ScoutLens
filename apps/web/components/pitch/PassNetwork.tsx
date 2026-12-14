'use client';

import { seriesColor } from '@/lib/chart-theme';
import { strings } from '@/lib/strings';
import type { Crop, Orientation } from './coords';
import { useMarks } from './marks';
import { Pitch, usePitch } from './Pitch';

/** One completed pass: who played it, who received it, and where each end was (pitch yards). */
export interface NetworkPass {
  passerId: number;
  recipientId: number | null;
  x: number;
  y: number;
  endX: number | null;
  endY: number | null;
}

export interface NetworkNode {
  id: number;
  name: string;
  /** Average of every place the player played a pass from or received one. */
  x: number;
  y: number;
  /** Passes played plus passes received: the touches the average is built from. */
  touches: number;
}

export interface NetworkEdge {
  a: number;
  b: number;
  /** Completed passes between the two, both directions together. */
  count: number;
}

export interface PassNetworkData {
  nodes: NetworkNode[];
  edges: NetworkEdge[];
}

/**
 * Builds the network from completed passes.
 *
 * Design position: edges are undirected (a to b and b to a add up) so one pair draws one line, not
 * two overlapping ones, and the line carries the pair's total link. A pass with no known receiver
 * still moves its passer's average but creates no edge: guessing a receiver would draw links that
 * never happened. `minPasses` hides one-off passes so the picture shows the team's habits.
 */
export function buildPassNetwork(
  passes: readonly NetworkPass[],
  names: ReadonlyMap<number, string>,
  minPasses: number,
): PassNetworkData {
  const sums = new Map<number, { x: number; y: number; n: number }>();
  const pairs = new Map<string, NetworkEdge>();
  const touch = (id: number, x: number, y: number) => {
    const s = sums.get(id) ?? { x: 0, y: 0, n: 0 };
    s.x += x;
    s.y += y;
    s.n += 1;
    sums.set(id, s);
  };
  for (const p of passes) {
    touch(p.passerId, p.x, p.y);
    if (p.recipientId === null || p.recipientId === p.passerId) continue;
    if (p.endX !== null && p.endY !== null) touch(p.recipientId, p.endX, p.endY);
    const a = Math.min(p.passerId, p.recipientId);
    const b = Math.max(p.passerId, p.recipientId);
    const key = `${a}-${b}`;
    const edge = pairs.get(key) ?? { a, b, count: 0 };
    edge.count += 1;
    pairs.set(key, edge);
  }
  const nodes = [...sums.entries()]
    .map(([id, s]) => ({
      id,
      name: names.get(id) ?? `Player ${id}`,
      x: s.x / s.n,
      y: s.y / s.n,
      touches: s.n,
    }))
    .sort((l, r) => l.id - r.id);
  const edges = [...pairs.values()]
    .filter((e) => e.count >= minPasses)
    .sort((l, r) => r.count - l.count || l.a - r.a || l.b - r.b);
  return { nodes, edges };
}

/** Line width in yards: 0.4 for the weakest drawn link, growing with the pair's pass count. */
const MIN_WIDTH = 0.4;
const WIDTH_PER_PASS = 0.12;
const MAX_WIDTH = 2.6;
const NODE_RADIUS = 1.9;

export function edgeWidth(count: number): number {
  return Math.min(MAX_WIDTH, MIN_WIDTH + count * WIDTH_PER_PASS);
}

function Network({
  data,
  markProps,
  byId,
}: {
  data: PassNetworkData;
  markProps: ReturnType<typeof useMarks>['markProps'];
  byId: Map<number, NetworkNode>;
}) {
  const { project } = usePitch();
  return (
    <g>
      <g aria-hidden="true">
        {data.edges.map((e) => {
          const a = byId.get(e.a);
          const b = byId.get(e.b);
          if (!a || !b) return null;
          const pa = project(a.x, a.y);
          const pb = project(b.x, b.y);
          return (
            <line
              key={`${e.a}-${e.b}`}
              x1={pa.x}
              y1={pa.y}
              x2={pb.x}
              y2={pb.y}
              stroke={seriesColor(1)}
              strokeOpacity={0.65}
              strokeWidth={edgeWidth(e.count)}
              strokeLinecap="round"
            />
          );
        })}
      </g>
      {data.nodes.map((n, i) => {
        const p = project(n.x, n.y);
        return (
          <circle
            key={n.id}
            cx={p.x}
            cy={p.y}
            r={NODE_RADIUS}
            fill={seriesColor(0)}
            stroke="var(--chalk)"
            strokeWidth={0.35}
            className="outline-none focus-visible:stroke-[1]"
            {...markProps(i, p, strings.replay.networkNodeTooltip(n.name, n.touches))}
          />
        );
      })}
    </g>
  );
}

/**
 * Pass network: players at their average position, joined by lines whose thickness is the
 * number of passes the pair exchanged. Nodes are focusable with a tooltip; the hidden table
 * lists every drawn link, so the thickness never carries the meaning alone.
 */
export function PassNetwork({
  data,
  orientation = 'horizontal',
  crop = 'full',
}: {
  data: PassNetworkData;
  orientation?: Orientation;
  crop?: Crop;
}) {
  const { tip, markProps, svgProps } = useMarks();
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const label = strings.replay.networkLabel(data.nodes.length, data.edges.length);
  return (
    <figure className="space-y-2">
      <Pitch label={label} orientation={orientation} crop={crop} tip={tip} svgProps={svgProps}>
        <Network data={data} markProps={markProps} byId={byId} />
      </Pitch>
      <figcaption className="text-sm text-chalk-2">{strings.replay.networkLegend}</figcaption>
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{strings.pitch.dataTable.type}</th>
              <th scope="col">{strings.pitch.dataTable.total}</th>
            </tr>
          </thead>
          <tbody>
            {data.edges.map((e) => (
              <tr key={`${e.a}-${e.b}`}>
                <td>
                  {strings.replay.networkEdgeRow(
                    byId.get(e.a)?.name ?? String(e.a),
                    byId.get(e.b)?.name ?? String(e.b),
                    e.count,
                  )}
                </td>
                <td>{e.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
