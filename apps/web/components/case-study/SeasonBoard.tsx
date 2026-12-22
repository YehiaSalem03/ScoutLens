/**
 * The season as a pitch: standing before the freeze on one half, after it on the other. Server
 * drawn in its finished state, flat from `md` and upright below it.
 *
 * Design position: every moving part (trail, start ring, magnet, hit ring, hit line, the cover
 * over the second half, stamp, closing sentence) is its own element with a `data-part`, and a
 * `data-player` where it belongs to one, laid out at its final place. An animation only has to
 * offset them; it never has to change this markup. The results under the board are real text, so
 * nothing is told by colour or position alone.
 */
import { shortName } from '@scoutlens/shared';
import type { CaseStudy, CaseStudyPlayer } from '@/lib/api';
import type { Orientation } from '@/components/pitch/coords';
import { cn } from '@/components/ui/cn';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { dayLabel, monthLabel } from './format';
import { seasonBoard, type Point } from './geometry';
import { closingTally, landingOrder } from './story';

const B = caseStudyStrings.board;

/** Name size in board units: 12px or more on the narrowest screen each drawing is shown on. */
const FONT: Record<Orientation, number> = { horizontal: 2.1, vertical: 3.1 };

const detailOf = (p: CaseStudyPlayer): string =>
  `${B.before(p.rank, p.pool_size, p.position_group)} ${B.after(p.after.percentile, p.after.hit)}`;

/** A found player is a ScoutLens pick, so red; anyone else is a plain magnet. */
const tone = (p: CaseStudyPlayer): string =>
  p.found ? 'var(--magnet-red)' : 'var(--magnet-neutral)';

/** The point `by` units from `from` towards `to`, so a trail starts at a ring's edge. */
function towards(from: Point, to: Point, by: number): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return {
    x: from.x + ((to.x - from.x) * by) / length,
    y: from.y + ((to.y - from.y) * by) / length,
  };
}

function Drawing({ study, orientation }: { study: CaseStudy; orientation: Orientation }) {
  const board = seasonBoard(study, orientation);
  const flat = orientation === 'horizontal';
  const { width, height, radius, hitLine } = board;
  const font = FONT[orientation];
  // Flat, names alternate below and above by depth, so neighbours at one height cannot collide.
  const byDepth = [...board.magnets].sort((a, b) => a.before.x - b.before.x);
  const parts = board.magnets.map((spot, i) => ({ spot, player: study.players[i]! }));
  const summary = B.summary(
    landingOrder(study.players).map((p) =>
      B.playerSummary(p.player_name, caseStudyStrings.stamps[p.label], detailOf(p)),
    ),
  );
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={summary}
      data-orientation={orientation}
      className={cn('h-auto w-full', flat ? 'hidden md:block' : 'mx-auto block max-w-md md:hidden')}
    >
      <rect
        x={0.2}
        y={0.2}
        width={width - 0.4}
        height={height - 0.4}
        rx={1.5}
        fill="var(--night-1)"
        stroke="var(--line-strong)"
        strokeWidth={0.4}
      />
      <g fill="none" stroke="var(--line-strong)" strokeWidth={0.4}>
        <line data-part="halfway" {...board.halfway} />
        <circle cx={board.centre.x} cy={board.centre.y} r={board.centre.radius} />
      </g>
      <rect
        data-part="cover"
        x={flat ? width / 2 : 0}
        y={flat ? 0 : height / 2}
        width={flat ? width / 2 : width}
        height={flat ? height : height / 2}
        fill="var(--night-0)"
        opacity={0}
      />
      <line data-part="hit-line" {...hitLine} stroke="var(--magnet-yellow)" strokeWidth={0.7} />
      <text
        x={flat ? width - 1 : hitLine.x1 + 1}
        y={flat ? hitLine.y1 - 1 : height - 2}
        textAnchor={flat ? 'end' : 'start'}
        fontSize={font}
        fill="var(--chalk)"
      >
        {B.hitLine}
      </text>
      {parts.map(({ spot, player }) => {
        const start = towards(spot.before, spot.after, radius);
        const end = towards(spot.after, spot.before, radius);
        return (
          <g key={player.player_id} fill="none">
            <line
              data-part="trail"
              data-player={player.key}
              x1={start.x}
              y1={start.y}
              x2={end.x}
              y2={end.y}
              stroke="var(--chalk-2)"
              strokeWidth={0.4}
              strokeDasharray="1.4 1.2"
              opacity={0.7}
            />
            <circle
              data-part="start-ring"
              data-player={player.key}
              cx={spot.before.x}
              cy={spot.before.y}
              r={radius - 0.3}
              stroke={tone(player)}
              strokeWidth={0.5}
              opacity={0.6}
            />
            {spot.cut && (
              <line
                data-part="cut"
                data-player={player.key}
                {...spot.cut}
                stroke="var(--chalk)"
                strokeWidth={0.7}
              />
            )}
          </g>
        );
      })}
      {parts.map(({ spot, player }) => {
        const hit = player.after.hit === true;
        const below = byDepth.indexOf(spot) % 2 === 0;
        const right = spot.after.x < width / 2;
        const name = flat
          ? {
              x: spot.after.x,
              y: below ? spot.after.y + radius + 1.2 + font * 0.8 : spot.after.y - radius - 1.8,
              textAnchor: 'middle' as const,
            }
          : {
              x: spot.after.x + (right ? 1 : -1) * (radius + 2),
              y: spot.after.y + font * 0.35,
              textAnchor: right ? ('start' as const) : ('end' as const),
            };
        return (
          <g key={player.player_id}>
            {hit && (
              <circle
                data-part="ring"
                data-player={player.key}
                cx={spot.after.x}
                cy={spot.after.y}
                r={radius + 0.6}
                fill="none"
                stroke="var(--magnet-yellow)"
                strokeWidth={1.1}
              />
            )}
            <g data-part="magnet" data-player={player.key}>
              <circle
                cx={spot.after.x}
                cy={spot.after.y}
                r={hit ? radius - 0.2 : radius - 0.6}
                fill={hit ? tone(player) : 'var(--night-1)'}
                stroke={tone(player)}
                strokeWidth={hit ? 0 : 1.2}
              />
              <text
                {...name}
                fontSize={font}
                fontWeight={600}
                fill="var(--chalk)"
                stroke="var(--night-1)"
                strokeWidth={0.8}
                style={{ paintOrder: 'stroke' }}
              >
                {shortName({ name: player.player_name })}
              </text>
            </g>
          </g>
        );
      })}
    </svg>
  );
}

function Swatch({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block size-3.5 shrink-0 rounded-token', className)}
      style={style}
    />
  );
}

const ring = '0 0 0 2px var(--magnet-yellow)';

export function SeasonBoard({ study }: { study: CaseStudy }) {
  const { matches, freeze_date } = study;
  const first = matches.first_date ? monthLabel(matches.first_date) : '';
  const last = matches.last_date ? dayLabel(matches.last_date) : '';
  const tally = closingTally(study.players);
  return (
    <figure data-part="board" className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        <p className="text-sm text-chalk-2 md:order-1">
          <span className="block font-semibold text-chalk">
            {B.beforeSpan(first, dayLabel(freeze_date))}
          </span>
          {B.beforeAxis}, <span className="md:hidden">{B.bestRight}</span>
          <span className="hidden md:inline">{B.bestTop}</span>
        </p>
        <div className="order-2 md:order-3 md:col-span-2">
          <Drawing study={study} orientation="horizontal" />
          <Drawing study={study} orientation="vertical" />
        </div>
        <p className="order-3 text-sm text-chalk-2 md:order-2 md:text-right">
          <span className="block font-semibold text-chalk">
            {B.afterSpan(dayLabel(freeze_date))} <span data-part="date">{last}</span>
          </span>
          {B.afterAxis}, <span className="md:hidden">{B.bestRight}</span>
          <span className="hidden md:inline">{B.bestTop}</span>
        </p>
      </div>
      <figcaption className="space-y-4">
        <ul data-part="results" className="grid gap-3 md:grid-cols-3">
          {landingOrder(study.players).map((p) => (
            <li
              key={p.player_id}
              data-part="result"
              data-player={p.key}
              className="border-t-2 border-line pt-2"
            >
              <p className="flex items-center gap-2 font-semibold text-chalk">
                <Swatch
                  style={{
                    background: p.after.hit ? tone(p) : 'transparent',
                    border: `2px solid ${tone(p)}`,
                    boxShadow: p.after.hit ? ring : undefined,
                  }}
                />
                {p.player_name}
              </p>
              <p data-part="stamp" data-player={p.key} className="mt-1 text-lg text-chalk">
                {caseStudyStrings.stamps[p.label]}
              </p>
              <p className="text-sm text-chalk-2">{detailOf(p)}</p>
            </li>
          ))}
        </ul>
        {tally.total > 0 && (
          <p data-part="closing" className="text-xl font-semibold text-chalk">
            {caseStudyStrings.closing(tally.total, tally.above, tally.picked)}
          </p>
        )}
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-chalk-2">
          <li className="flex items-center gap-2">
            <Swatch className="bg-magnet-red" />
            {B.legendPicked}
          </li>
          <li className="flex items-center gap-2">
            <Swatch className="bg-magnet-neutral" />
            {B.legendPlain}
          </li>
          <li className="flex items-center gap-2">
            <Swatch className="bg-magnet-neutral" style={{ boxShadow: ring }} />
            {B.legendHit}
          </li>
          <li className="flex items-center gap-2">
            <Swatch className="border-2 border-magnet-neutral" />
            {B.legendMiss}
          </li>
          <li>{B.legendLine(study.hit_percentile)}</li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="inline-block h-0.5 w-3.5 bg-chalk" />
            {B.legendCut(study.picks_per_group)}
          </li>
        </ul>
        <p className="max-w-prose text-sm text-chalk-2">{B.joins}</p>
      </figcaption>
    </figure>
  );
}
