'use client';

import { useMemo } from 'react';
import { Button } from '@/components/ui/Button';
import type { MatchDetail, MatchStats } from '@/lib/api';
import { strings } from '@/lib/strings';
import { MomentumPanel, ShotsPanel, XgPanel } from './ChartPanels';
import { EventFeed } from './EventFeed';
import { FollowPanel } from './FollowPanel';
import { LivePanel } from './LivePanel';
import { NetworkPanel } from './NetworkPanel';
import { PlayerStatsPanel } from './PlayerStatsPanel';
import { ReplayMatchProvider } from './ReplayAsk';
import { ReplayControls } from './ReplayControls';
import {
  latestSubImpact,
  momentumGoals,
  momentumSeries,
  nameIndex,
  shotRows,
  xgAvailable,
  xgSeries,
  type Side,
} from './replay-model';
import { Scoreboard } from './Scoreboard';
import { SubImpactPanel } from './SubImpact';
import { useFollowedRows } from './useFollowedRows';
import { useReplay, type ReplaySourceFactory, type ReplaySpeed } from './useReplay';
import { useScrollToStage } from './useScrollToStage';
import { useScrubbedFrames } from './useScrubbedFrames';

const R = strings.replay;

/**
 * The running replay: one stream, many panels. The panels read `view`, the frames up to the
 * scrub cursor (`useScrubbedFrames`).
 */
export function ReplayStage({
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
  const top = useScrollToStage();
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
  const { cursor, setCursor, view, current, lastIndex, clock } = useScrubbedFrames(replay.frames);

  const shots = useMemo(() => shotRows(view), [view]);
  const series = useMemo(() => xgSeries(view, teamNames), [view, teamNames]);
  const momentum = useMemo(() => momentumSeries(view), [view]);
  const goals = useMemo(() => momentumGoals(view), [view]);
  const hasXg = xgAvailable(view);
  const { followed, setFollowed, toggleFollow, rows, followedRows } = useFollowedRows({
    match,
    stats,
    frames: view,
    atFullTime: replay.status === 'ended' && cursor === null,
  });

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
          <LivePanel frames={view} speed={speed} teamNames={teamNames} shots={shots} />
          <ShotsPanel shots={shots} />
          <XgPanel series={series} hasXg={hasXg} />
          <MomentumPanel frames={view} points={momentum} teamNames={teamNames} goals={goals} />
          <div className="space-y-4 rounded-board border border-line bg-slate p-4">
            <EventFeed frames={view} teamNames={teamNames} names={names} comp={match.comp_season} />
          </div>
          <NetworkPanel
            frames={view}
            names={names}
            teamNames={teamNames}
            comp={match.comp_season}
          />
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
