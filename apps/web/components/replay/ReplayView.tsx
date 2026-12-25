'use client';

import { TUNABLES } from '@scoutlens/shared';
import Link from 'next/link';
import { parseAsArrayOf, parseAsInteger, useQueryState } from 'nuqs';
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { buildPassNetwork, PassNetwork } from '@/components/pitch/PassNetwork';
import { ShotMap } from '@/components/pitch/ShotMap';
import { XgTimeline } from '@/components/pitch/XgTimeline';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Input';
import type { MatchDetail, MatchStats } from '@/lib/api';
import { strings } from '@/lib/strings';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { EventFeed } from './EventFeed';
import { Term } from '@/components/ui/Term';
import { FollowPanel } from './FollowPanel';
import { finalRows, liveRows, playerHref, sanitiseFollow } from './follow-model';
import { LiveBallPitch } from './LiveBallPitch';
import { MomentumChart } from './MomentumChart';
import { PlayerStatsPanel } from './PlayerStatsPanel';
import { ReplayAsk, ReplayMatchProvider } from './ReplayAsk';
import { PreKickoff } from './PreKickoff';
import { ReplayControls } from './ReplayControls';
import {
  formatClock,
  latestSubImpact,
  momentumGoals,
  momentumSeries,
  nameIndex,
  passesOf,
  shotRows,
  xgAvailable,
  xgSeries,
  type Side,
} from './replay-model';
import { Scoreboard } from './Scoreboard';
import { SubImpactPanel } from './SubImpact';
import {
  DEFAULT_REPLAY_SPEED,
  useReplay,
  type ReplaySourceFactory,
  type ReplaySpeed,
} from './useReplay';

const R = strings.replay;

/**
 * The replay screen (client). It opens on the pre-kick-off board and mounts the stream only once
 * "Watch the full match" is pressed: the stream is `ReplayStage`, which owns `useReplay`, so a
 * visit that only looks at the line-ups never opens a replay connection.
 */
export function ReplayView({
  match,
  factory,
  initialSpeed = DEFAULT_REPLAY_SPEED,
  initialFrom = 0,
  score,
  moments,
  fullTime,
  boards,
  stats = null,
}: {
  match: MatchDetail;
  factory?: ReplaySourceFactory;
  initialSpeed?: ReplaySpeed;
  /** Event index to open the replay at, from a `?from=` link. */
  initialFrom?: number;
  /** The pre-kick-off final score, full-time stats panel and line-ups, drawn on the server. */
  score: ReactNode;
  moments?: ReactNode;
  fullTime?: ReactNode;
  boards: ReactNode;
  /** Final figures of the match: the player table switches to them at full time. */
  stats?: MatchStats | null;
}) {
  const [speed, setSpeed] = useState<ReplaySpeed>(initialSpeed);
  // A link to one moment (?from=) skips the pre-kick-off screen: the visitor came to watch that action.
  const [started, setStarted] = useState(initialFrom > 0);
  return started ? (
    <ReplayStage
      match={match}
      factory={factory}
      speed={speed}
      onSpeed={setSpeed}
      stats={stats}
      startFrom={initialFrom}
    />
  ) : (
    <PreKickoff
      score={score}
      moments={moments}
      stats={fullTime}
      boards={boards}
      speed={speed}
      onSpeed={setSpeed}
      onStart={() => setStarted(true)}
    />
  );
}

/**
 * The running replay: one stream, many panels. The panels read `view`, the frames up to the
 * scrub cursor, so dragging the slider back rewinds every panel at once while the stream keeps
 * filling the list behind it. Panels are fed a deferred copy so a 20x stream cannot make the
 * pause button wait for a re-render of 3,000 frames.
 */
function ReplayStage({
  match,
  factory,
  speed,
  onSpeed,
  stats,
  startFrom,
}: {
  match: MatchDetail;
  factory?: ReplaySourceFactory | undefined;
  speed: ReplaySpeed;
  onSpeed: (s: ReplaySpeed) => void;
  stats: MatchStats | null;
  startFrom?: number | undefined;
}) {
  // Followed players are kept in `?follow=` (a comma list); the figures are counted from the frames.
  const [followParam, setFollowParam] = useQueryState('follow', parseAsArrayOf(parseAsInteger));
  const [cursor, setCursor] = useState<number | null>(null);
  const [networkSide, setNetworkSide] = useState<Side>('home');
  // Below lg the live pitch and the shot map share one slot; from lg up both are shown.
  const [pitchView, setPitchView] = useState<'live' | 'shots'>('live');
  // Play is pressed below the line-ups, so the stage would open scrolled past its own scoreboard
  // and live pitch. Bring the top of the stage into view once, only when it starts above the screen.
  const top = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const el = top.current;
    if (el && el.getBoundingClientRect().top < 0)
      el.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    // Once, when the stage mounts.
  }, []);
  const replay = useReplay({
    matchId: match.match_id,
    speed,
    factory,
    ...(startFrom ? { startFrom } : {}),
  });

  const teamNames = useMemo<Record<Side, string>>(
    () => ({ home: match.home.name, away: match.away.name }),
    [match],
  );
  const names = useMemo(() => nameIndex(match), [match]);
  const view = useDeferredValue(
    useMemo(
      () => (cursor === null ? replay.frames : replay.frames.slice(0, cursor + 1)),
      [replay.frames, cursor],
    ),
  );
  const current = view.at(-1) ?? null;
  const lastIndex = Math.max(0, replay.frames.length - 1);
  // The slider and its clock read the live frames, not the deferred panel copy: otherwise at 20x the
  // thumb sits at the live edge while the clock still shows an early minute.
  const scrubFrame = replay.frames[cursor ?? lastIndex] ?? null;
  const clock = scrubFrame ? formatClock(scrubFrame.minute, scrubFrame.second) : '0:00';

  const shots = useMemo(() => shotRows(view), [view]);
  const series = useMemo(() => xgSeries(view, teamNames), [view, teamNames]);
  const momentum = useMemo(() => momentumSeries(view), [view]);
  const goals = useMemo(() => momentumGoals(view), [view]);
  const hasXg = xgAvailable(view);
  const network = useMemo(
    () =>
      buildPassNetwork(
        passesOf(view, networkSide),
        names,
        TUNABLES.replay.passNetworkMinPasses.value,
      ),
    [view, networkSide, names],
  );
  const inMatch = useMemo(
    () => new Set([...match.lineups.home, ...match.lineups.away].map((p) => p.player_id)),
    [match],
  );
  const followed = useMemo(() => sanitiseFollow(followParam, inMatch), [followParam, inMatch]);
  const setFollowed = useCallback(
    (ids: number[]) => void setFollowParam(ids.length === 0 ? null : ids),
    [setFollowParam],
  );
  const toggleFollow = useCallback(
    (id: number) =>
      setFollowed(followed.includes(id) ? followed.filter((x) => x !== id) : [...followed, id]),
    [followed, setFollowed],
  );
  // Rows follow the cursor: scrubbing back rewinds the table and the cards with the other panels.
  // At the live edge after full time they are the API's final figures.
  const clockMinute = current?.minute ?? 0;
  const atFullTime = replay.status === 'ended' && cursor === null;
  const rows = useMemo(
    () =>
      atFullTime && stats !== null && stats.players.length > 0
        ? finalRows(match, stats.players)
        : liveRows(match, view, clockMinute),
    [atFullTime, stats, match, view, clockMinute],
  );
  // Followed cards are always live counts so that they have the same shape before and after full time.
  const followedRows = useMemo(() => {
    const live = liveRows(match, view, clockMinute);
    return followed.flatMap((id) => live.filter((r) => r.playerId === id));
  }, [followed, match, view, clockMinute]);

  return (
    <ReplayMatchProvider matchId={match.match_id}>
      <div ref={top} className="scroll-mt-20 space-y-4">
        <Scoreboard home={match.home.name} away={match.away.name} frame={current} speed={speed} />
        <ReplayControls
          status={replay.status}
          paused={replay.paused}
          speed={speed}
          onSpeed={onSpeed}
          onPlay={replay.play}
          onPause={replay.pause}
          onRestart={() => {
            setCursor(null);
            replay.restart();
          }}
          onRetry={replay.retry}
          scrub={{
            count: replay.frames.length,
            index: cursor ?? lastIndex,
            clock,
            onChange: (i) => setCursor(i >= lastIndex ? null : i),
          }}
        />
        {replay.status === 'error' && (
          <p role="alert" className="text-sm text-danger">
            {R.streamError}
          </p>
        )}
        {cursor !== null && (
          <p className="flex items-center gap-3 text-sm text-chalk-2">
            <span>{R.viewingEarlier(clock)}</span>
            <Button size="sm" onClick={() => setCursor(null)}>
              {R.backToLive}
            </Button>
          </p>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section
            aria-labelledby="live-title"
            data-testid="live-section"
            className="space-y-2 rounded-board border border-line bg-slate p-4 lg:col-span-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="live-title" className="text-lg">
                {R.live.title}
              </h2>
              <div
                role="group"
                aria-label={R.live.toggleLabel}
                className="flex items-center gap-2 lg:hidden"
              >
                {(
                  [
                    ['live', R.live.showLive],
                    ['shots', R.live.showShots],
                  ] as const
                ).map(([view, label]) => (
                  <button
                    key={view}
                    type="button"
                    aria-pressed={pitchView === view}
                    onClick={() => setPitchView(view)}
                    className={`rounded-token border px-3 py-1 text-base font-medium transition-colors duration-(--dur-1) ${
                      pitchView === view
                        ? 'border-chalk bg-chalk text-board'
                        : 'border-line-strong text-chalk hover:bg-slate-2'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className={pitchView === 'live' ? undefined : 'hidden lg:block'}>
              <LiveBallPitch frames={view} speed={speed} teamNames={teamNames} />
            </div>
            {pitchView === 'shots' && (
              <div className="lg:hidden" data-testid="live-section-shots">
                <ShotMap rows={shots} crop="full" />
                <p className="text-sm text-chalk-2">{R.shotsCaveat}</p>
              </div>
            )}
          </section>
          <section
            aria-labelledby="shots-title"
            className="hidden space-y-2 rounded-board border border-line bg-slate p-4 lg:block"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="shots-title" className="text-lg">
                <Term id="xg">{R.shotsTitle}</Term>
              </h2>
              <ReplayAsk cardId="replay_shots" title={R.shotsTitle} />
            </div>
            <ShotMap rows={shots} crop="full" />
            <p className="text-sm text-chalk-2">{R.shotsCaveat}</p>
          </section>
          <section
            aria-labelledby="xg-title"
            className="space-y-2 rounded-board border border-line bg-slate p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="xg-title" className="text-lg">
                <Term id="xg">{R.xgTitle}</Term>
              </h2>
              <ReplayAsk cardId="replay_xg" title={R.xgTitle} />
            </div>
            {hasXg ? (
              <XgTimeline series={series} />
            ) : (
              <p className="text-sm text-chalk-2">{R.xgUnavailable}</p>
            )}
          </section>
          <section
            aria-labelledby="momentum-title"
            className="space-y-2 rounded-board border border-line bg-slate p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="momentum-title" className="text-lg">
                <Term id="momentum">{R.momentumTitle}</Term>
              </h2>
              <ReplayAsk cardId="replay_momentum" title={R.momentumTitle} />
            </div>
            {view.some((f) => f.momentum !== null) || view.length === 0 ? (
              <MomentumChart points={momentum} names={teamNames} goals={goals} />
            ) : (
              <p className="text-sm text-chalk-2">{R.momentumUnavailable}</p>
            )}
          </section>
          <div className="space-y-4 rounded-board border border-line bg-slate p-4">
            <EventFeed frames={view} teamNames={teamNames} names={names} comp={match.comp_season} />
          </div>
          <section
            aria-labelledby="network-title"
            className="space-y-2 rounded-board border border-line bg-slate p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="network-title" className="flex items-center gap-2 text-lg">
                {R.networkTitle}
                <ReplayAsk cardId="replay_network" title={R.networkTitle} />
              </h2>
              <label className="flex items-center gap-2 text-sm">
                <span className="text-chalk-2">{R.networkTeam}</span>
                <Select
                  value={networkSide}
                  onChange={(e) => setNetworkSide(e.target.value as Side)}
                >
                  <option value="home">{teamNames.home}</option>
                  <option value="away">{teamNames.away}</option>
                </Select>
              </label>
            </div>
            {network.nodes.length === 0 ? (
              <p className="text-sm text-chalk-2">{R.networkEmpty}</p>
            ) : (
              <PassNetwork data={network} />
            )}
            {network.nodes.length > 0 && (
              <ul aria-label={R.networkPlayers} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {network.nodes.map((n) => (
                  <li key={n.id}>
                    <Link
                      href={playerHref(n.id, match.comp_season)}
                      aria-label={R.networkPlayerLink(n.name, n.touches)}
                      className="underline decoration-chalk-2 decoration-dotted underline-offset-2 hover:decoration-solid"
                    >
                      {n.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-sm text-chalk-2">
              {R.networkNote(TUNABLES.replay.passNetworkMinPasses.value)}
            </p>
          </section>
          <div className="space-y-4 rounded-board border border-line bg-slate p-4">
            <FollowPanel
              lineups={match.lineups}
              teamNames={teamNames}
              rows={followedRows}
              followed={followed}
              onChange={setFollowed}
              comp={match.comp_season}
            />
          </div>
          <div className="min-w-0 rounded-board border border-line bg-slate p-4 lg:col-span-2">
            <PlayerStatsPanel
              rows={rows}
              followed={followed}
              onToggle={toggleFollow}
              comp={match.comp_season}
              clock={clock}
            />
          </div>
          <div className="rounded-board border border-line bg-slate p-4 lg:col-span-2">
            <SubImpactPanel subs={latestSubImpact(view)} names={names} teamNames={teamNames} />
          </div>
        </div>
      </div>
    </ReplayMatchProvider>
  );
}
