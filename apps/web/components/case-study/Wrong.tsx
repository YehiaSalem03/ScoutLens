/**
 * Part five: where the shortlist was wrong, at the same width and weight as the part that shows
 * how it did: who it missed, who fell furthest, the worst position and every miss by name.
 */
import Link from 'next/link';
import { shortName } from '@scoutlens/shared';
import { PercentileBar } from '@/components/ui/PercentileBar';
import type { CaseStudy, CaseStudyPick, CaseStudyPlayer } from '@/lib/api';
import { positionLabel } from '@/lib/format';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { profileHref } from './format';
import {
  biggestFall,
  gapToLastPick,
  hitsOnlyBy,
  misses,
  missedPlayers,
  positionRecords,
  type Fall,
  type PickGap,
} from './story';

const W = caseStudyStrings.wrong;

function Block({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="min-w-0 space-y-3 border-t-2 border-line pt-3">
      <h3 id={id} className="text-xl font-semibold text-chalk">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** The player's score against the last one picked in the position, the difference hatched. */
function ScoreGap({ player, gap }: { player: CaseStudyPlayer; gap: PickGap }) {
  const at = (score: number) => `${Math.max(0, Math.min(100, score))}%`;
  const rows = [
    { name: player.player_name, score: gap.score, tone: 'bg-magnet-neutral' },
    { name: W.lastPicked(gap.last.player_name), score: gap.lastScore, tone: 'bg-magnet-red' },
  ];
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
        className="space-y-2"
      >
        {rows.map((row) => (
          <div key={row.name}>
            <p className="flex justify-between gap-3 text-sm text-chalk">
              <span>{row.name}</span>
              <span className="num">{Math.round(row.score * 10) / 10}</span>
            </p>
            <div className="relative h-3 rounded-token bg-slate-2">
              <span
                className={`block h-3 rounded-token ${row.tone}`}
                style={{ width: at(row.score) }}
              />
              {gap.gap > 0 && (
                <span
                  className="absolute inset-y-0 border-x-2 border-chalk"
                  style={{ left: at(gap.score), width: at(gap.gap) }}
                />
              )}
            </div>
          </div>
        ))}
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
              <PercentileBar key={m.metric_id} label={m.label} percentile={m.percentile} />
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
  const y = (standing: number) => 6 + (1 - standing / 100) * 62;
  const line = y(study.hit_percentile);
  const hit = fall.pick.hit === true;
  const summary = W.fall(fall.pick.player_name, fall.pick.rank, fall.to);
  return (
    <svg
      viewBox="0 0 80 74"
      role="img"
      aria-label={summary}
      className="mx-auto block h-auto w-full max-w-sm"
    >
      <g fill="none" stroke="var(--line-strong)" strokeWidth={0.4}>
        <rect x={0.2} y={0.2} width={79.6} height={73.6} rx={1.5} fill="var(--night-1)" />
        <path d="M 28 73.8 A 12 12 0 0 1 52 73.8" />
      </g>
      <line x1={0} y1={line} x2={80} y2={line} stroke="var(--magnet-yellow)" strokeWidth={0.7} />
      <line
        x1={30}
        y1={y(fall.from) + 4}
        x2={30}
        y2={y(fall.to) - 4}
        stroke="var(--chalk-2)"
        strokeWidth={0.7}
        strokeDasharray="1.6 1.2"
      />
      <circle
        cx={30}
        cy={y(fall.from)}
        r={3.7}
        fill="none"
        stroke="var(--magnet-red)"
        strokeWidth={0.6}
      />
      {hit && (
        <circle
          cx={30}
          cy={y(fall.to)}
          r={4.6}
          fill="none"
          stroke="var(--magnet-yellow)"
          strokeWidth={1}
        />
      )}
      <circle
        cx={30}
        cy={y(fall.to)}
        r={hit ? 3.8 : 3.4}
        fill={hit ? 'var(--magnet-red)' : 'var(--night-1)'}
        stroke="var(--magnet-red)"
        strokeWidth={hit ? 0 : 1.2}
      />
      <g fontSize={3.4} fill="var(--chalk)">
        <text x={38} y={y(fall.from) + 1.2}>
          {W.fallFrom}
        </text>
        <text x={38} y={y(fall.to) + 1.2} fontWeight={600}>
          {shortName({ name: fall.pick.player_name })}, {W.fallTo.toLowerCase()}
        </text>
      </g>
    </svg>
  );
}

function MissList({ study, picks }: { study: CaseStudy; picks: readonly CaseStudyPick[] }) {
  return (
    <ul className="flex flex-wrap gap-x-5">
      {picks.map((p) => (
        <li key={p.player_id}>
          <Link
            href={profileHref(p.player_id, study.comp_season)}
            className="inline-flex min-h-11 items-center gap-1 text-base text-chalk"
          >
            <span className="underline underline-offset-4">{p.player_name}</span>
            <span className="text-sm text-chalk-2">
              {positionLabel(p.position_group)}
              {p.barely_played ? `, ${W.barely}` : ''}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Wrong({ study }: { study: CaseStudy }) {
  const fall = biggestFall(study);
  const worst = positionRecords(study);
  const missed = misses(study);
  const theirs = hitsOnlyBy(study);
  return (
    <section aria-labelledby="case-wrong" className="space-y-8">
      <h2 id="case-wrong" className="text-2xl md:text-3xl">
        {W.heading}
      </h2>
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
      <Block id="case-worst" title={W.worstHeading}>
        <p className="text-sm text-chalk-2">{W.positionsNote}</p>
        <ol data-part="positions" className="max-w-3xl space-y-2">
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
      <Block id="case-misses" title={W.missesHeading}>
        <p className="text-sm text-chalk-2">{caseStudyStrings.cards.fullSeason}</p>
        {missed.length > 0 ? (
          <MissList study={study} picks={missed} />
        ) : (
          <p className="text-base text-chalk">{W.noMisses}</p>
        )}
      </Block>
      <Block id="case-theirs" title={W.theirsHeading}>
        {theirs.length > 0 ? (
          <>
            <p className="text-sm text-chalk-2">{caseStudyStrings.cards.fullSeason}</p>
            <MissList study={study} picks={theirs} />
          </>
        ) : (
          <p className="text-base text-chalk">{W.noTheirs}</p>
        )}
      </Block>
    </section>
  );
}
