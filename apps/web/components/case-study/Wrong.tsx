/**
 * Part five: where the shortlist was wrong, at the same width and weight as the part that shows
 * how it did: who it missed, who fell furthest, the worst position and every miss by name.
 */
import Link from 'next/link';
import type { PositionGroupId } from '@scoutlens/shared';
import { initialsOf } from '@/components/ui/MagnetToken';
import { PercentileBar } from '@/components/ui/PercentileBar';
import type { CaseStudy, CaseStudyPick, CaseStudyPlayer } from '@/lib/api';
import { positionLabel } from '@/lib/format';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { profileHref } from './format';
import { fallBoard, FALL_FONT } from './geometry';
import {
  biggestFall,
  gapToLastPick,
  headToHead,
  hitsOnlyBy,
  misses,
  missedPlayers,
  positionRecords,
  scoredGroups,
  type Fall,
  type PickGap,
} from './story';

const W = caseStudyStrings.wrong;

function Block({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="min-w-0 space-y-3 border-t-2 border-line pt-3">
      <h3 id={id} className="text-lg font-semibold text-chalk">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** The player's score and the last pick's on one scale, with one line at the score that got in. */
function ScoreGap({ player, gap }: { player: CaseStudyPlayer; gap: PickGap }) {
  const at = (score: number) => `${Math.max(0, Math.min(100, score))}%`;
  const figure = (name: string, score: number) => (
    <p className="flex justify-between gap-3 text-sm text-chalk">
      <span>{name}</span>
      <span className="num">{Math.round(score * 10) / 10}</span>
    </p>
  );
  const bar = (score: number, tone: string) => (
    <div className="h-3 rounded-token bg-slate-2">
      <span className={`block h-3 rounded-token ${tone}`} style={{ width: at(score) }} />
    </div>
  );
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-semibold text-chalk-2">{W.scoreHeading}</h4>
      <div
        role="img"
        aria-label={W.gapSummary(
          player.player_name,
          gap.score,
          gap.last.player_name,
          gap.lastScore,
        )}
        className="space-y-1"
      >
        {figure(player.player_name, gap.score)}
        {/* The bars touch the line, the words stay outside it. */}
        <div data-part="score-bars" className="relative space-y-1.5 py-1">
          {bar(gap.score, 'bg-magnet-neutral')}
          {bar(gap.lastScore, 'bg-magnet-red')}
          <span
            data-part="score-line"
            className="absolute inset-y-0 -translate-x-1/2 border-l-2 border-chalk"
            style={{ left: at(gap.lastScore) }}
          />
        </div>
        {figure(W.lastPicked(gap.last.player_name), gap.lastScore)}
      </div>
      {gap.gap > 0 && <p className="text-base text-chalk">{W.gap(gap.gap)}</p>}
    </div>
  );
}

function Missed({ study }: { study: CaseStudy }) {
  const missed = missedPlayers(study.players);
  return (
    <Block id="case-missed" title={W.missedHeading(missed.length)}>
      {missed.length === 0 && <p className="text-base text-chalk">{W.noneMissed}</p>}
      {missed.map((player) => {
        const gap = gapToLastPick(study, player);
        return (
          <div key={player.player_id} className="space-y-3">
            <p className="text-lg font-semibold text-chalk">{player.player_name}</p>
            {player.key_metrics.map((m) => (
              <PercentileBar
                key={m.metric_id}
                label={m.label}
                percentile={m.percentile}
                tone="weak"
              />
            ))}
            {gap && <ScoreGap player={player} gap={gap} />}
          </div>
        );
      })}
      {study.players
        .filter((p) => p.label === 'not_found_not_contradicted')
        .map((p) => (
          <p key={p.player_id} className="max-w-prose text-base text-chalk">
            {W.notContradicted(p.player_name)} {W.notContradictedLimit}
          </p>
        ))}
    </Block>
  );
}

/** One long line down half a pitch, from the standing on the day to the standing afterwards. */
function FallDrawing({ study, fall }: { study: CaseStudy; fall: Fall }) {
  const board = fallBoard(fall.from, fall.to, study.hit_percentile);
  const { from, to, radius } = board;
  const hit = fall.pick.hit === true;
  const name = fall.pick.player_name;
  const words = (
    label: { x: number; y: [number, number] },
    lines: [string, string],
    bold: boolean,
  ) => (
    <text fontSize={FALL_FONT} fill="var(--chalk)">
      <tspan x={label.x} y={label.y[0]} fontWeight={bold ? 600 : 500}>
        {lines[0]}
      </tspan>
      <tspan x={label.x} y={label.y[1]} fill="var(--chalk-2)">
        {lines[1]}
      </tspan>
    </text>
  );
  const initials = (y: number, fill: string) => (
    <text x={from.x} y={y + 1} textAnchor="middle" fontSize={2.8} fontWeight={600} fill={fill}>
      {initialsOf(name)}
    </text>
  );
  return (
    <svg
      viewBox={`0 0 ${board.width} ${board.height}`}
      role="img"
      aria-label={W.fall(name, fall.pick.rank, fall.to)}
      data-part="fall"
      className="mx-auto block h-auto w-full max-w-sm"
    >
      <rect
        x={0.2}
        y={0.2}
        width={board.width - 0.4}
        height={board.height - 0.4}
        rx={1.5}
        fill="var(--night-1)"
        stroke="var(--line-strong)"
        strokeWidth={0.4}
      />
      <line {...board.hitLine} stroke="var(--magnet-yellow)" strokeWidth={0.5} />
      <line
        x1={from.x}
        y1={from.y + radius}
        x2={to.x}
        y2={to.y - radius}
        stroke="var(--chalk-2)"
        strokeWidth={0.5}
      />
      <circle
        cx={from.x}
        cy={from.y}
        r={radius - 0.3}
        fill="var(--night-1)"
        stroke="var(--magnet-red)"
        strokeWidth={0.6}
      />
      {initials(from.y, 'var(--chalk)')}
      {hit && (
        <circle
          cx={to.x}
          cy={to.y}
          r={radius + 0.4}
          fill="none"
          stroke="var(--magnet-yellow)"
          strokeWidth={0.8}
        />
      )}
      <circle
        cx={to.x}
        cy={to.y}
        r={hit ? radius : radius - 0.5}
        fill={hit ? 'var(--magnet-red)' : 'var(--night-1)'}
        stroke={hit ? 'none' : 'var(--magnet-red)'}
        strokeWidth={1}
      />
      {initials(to.y, hit ? 'var(--magnet-ink)' : 'var(--chalk)')}
      {words(board.fromLabel, W.fallFrom(fall.pick.rank), false)}
      {words(board.toLabel, W.fallTo(fall.to), true)}
    </svg>
  );
}

/** How a name in the two lists is marked: a ScoutLens miss hollow, the other list's hit ringed. */
const SWATCH = {
  miss: 'border-2 border-magnet-red',
  theirs: 'bg-magnet-blue shadow-[0_0_0_2px_var(--magnet-yellow)]',
} as const;

/** Names in a column for each position, so both lists read across the same five places. */
function ByPosition({
  study,
  groups,
  picks,
  kind,
}: {
  study: CaseStudy;
  groups: readonly PositionGroupId[];
  picks: readonly CaseStudyPick[];
  kind: keyof typeof SWATCH;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-5">
      {groups.map((group) => {
        const mine = picks.filter((p) => p.position_group === group);
        return (
          <div key={group} data-part="position" className="min-w-0">
            <h4 className="text-sm font-semibold text-chalk-2">{positionLabel(group)}</h4>
            {mine.length === 0 ? (
              <p className="py-2 text-sm text-chalk-2">{W.nobody}</p>
            ) : (
              <ul>
                {mine.map((p) => (
                  <li key={p.player_id}>
                    <Link
                      href={profileHref(p.player_id, study.comp_season)}
                      className="flex min-h-11 items-center gap-2.5 py-1 text-base text-chalk"
                    >
                      <span
                        aria-hidden="true"
                        data-swatch={kind}
                        className={`size-3 shrink-0 rounded-token ${SWATCH[kind]}`}
                      />
                      <span className="min-w-0">
                        <span className="underline underline-offset-4">{p.player_name}</span>
                        {p.barely_played && (
                          <span className="block text-sm text-chalk-2">{W.barely}</span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function Wrong({ study }: { study: CaseStudy }) {
  const fall = biggestFall(study);
  const worst = positionRecords(study);
  const groups = scoredGroups(study);
  const missed = misses(study);
  const theirs = hitsOnlyBy(study);
  const counts = headToHead(study);
  return (
    <section aria-labelledby="case-wrong" className="space-y-8">
      <div className="space-y-3">
        <h2 id="case-wrong" className="text-2xl md:text-3xl">
          {W.heading}
        </h2>
        <p data-part="lead" className="max-w-3xl text-lg text-chalk md:text-2xl">
          {W.lead(counts.missed, counts.picks, counts.theirsOnly)}
        </p>
      </div>
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-x-10">
        <Missed study={study} />
        <Block id="case-fall" title={W.fallHeading}>
          {fall ? (
            <>
              <FallDrawing study={study} fall={fall} />
              <p className="text-base text-chalk">
                {W.fall(fall.pick.player_name, fall.pick.rank, fall.to)}
              </p>
            </>
          ) : (
            <p className="text-base text-chalk">{W.noFall}</p>
          )}
        </Block>
      </div>
      <Block id="case-positions" title={W.positionsHeading}>
        <ol data-part="positions" className="space-y-2">
          {worst.map((r) => (
            <li
              key={r.position_group}
              className="grid grid-cols-[9rem_minmax(0,1fr)_3.5rem] items-center gap-x-3 text-sm text-chalk"
            >
              <span>{positionLabel(r.position_group)}</span>
              <span aria-hidden="true" className="h-3 rounded-token bg-slate-2">
                <span
                  className="block h-3 rounded-token bg-magnet-red"
                  style={{ width: `${(r.hits / r.picks) * 100}%` }}
                />
              </span>
              <span className="num text-right">{W.positionRow(r.hits, r.picks)}</span>
            </li>
          ))}
        </ol>
      </Block>
      <div data-part="name-lists" className="space-y-8">
        {(missed.length > 0 || theirs.length > 0) && (
          <p className="text-sm text-chalk-2">{caseStudyStrings.cards.fullSeason}</p>
        )}
        <Block id="case-misses" title={W.missesHeading}>
          {missed.length > 0 ? (
            <ByPosition study={study} groups={groups} picks={missed} kind="miss" />
          ) : (
            <p className="text-base text-chalk">{W.noMisses}</p>
          )}
        </Block>
        <Block id="case-theirs" title={W.theirsHeading}>
          {theirs.length > 0 ? (
            <ByPosition study={study} groups={groups} picks={theirs} kind="theirs" />
          ) : (
            <p className="text-base text-chalk">{W.noTheirs}</p>
          )}
        </Block>
      </div>
    </section>
  );
}
