'use client';

import { TUNABLES } from '@scoutlens/shared';
import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { buildPassNetwork, PassNetwork } from '@/components/pitch/PassNetwork';
import { ShotMap } from '@/components/pitch/ShotMap';
import { XgTimeline } from '@/components/pitch/XgTimeline';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Input';
import type { MatchDetail } from '@/lib/api';
import { strings } from '@/lib/strings';
import { EventFeed } from './EventFeed';
import { FocusPlayerSelect, FocusTotals } from './FocusPlayerSelect';
import { MomentumChart } from './MomentumChart';
import { PreKickoff } from './PreKickoff';
import { ReplayControls } from './ReplayControls';
import {
  formatClock,
  latestFocus,
  latestSubImpact,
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
 * "Play from kick-off" is pressed: the stream is `ReplayStage`, which owns `useReplay`, so a
 * visit that only looks at the line-ups never opens a replay connection.
 */
export function ReplayView({
  match,
  factory,
  initialSpeed = DEFAULT_REPLAY_SPEED,
  score,
  boards,
}: {
  match: MatchDetail;
  factory?: ReplaySourceFactory;
  initialSpeed?: ReplaySpeed;
  /** The pre-kick-off final score and line-ups, drawn on the server. */
  score: ReactNode;
  boards: ReactNode;
}) {
  const [speed, setSpeed] = useState<ReplaySpeed>(initialSpeed);
  const [started, setStarted] = useState(false);
  return started ? (
    <ReplayStage match={match} factory={factory} speed={speed} onSpeed={setSpeed} />
  ) : (
    <PreKickoff
      score={score}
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
}: {
  match: MatchDetail;
  factory?: ReplaySourceFactory | undefined;
  speed: ReplaySpeed;
  onSpeed: (s: ReplaySpeed) => void;
}) {
  const [focusPlayer, setFocusPlayer] = useState<number | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [networkSide, setNetworkSide] = useState<Side>('home');
  const replay = useReplay({ matchId: match.match_id, speed, focusPlayer, factory });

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
  const focus = latestFocus(view);
  const focusName = focusPlayer !== null ? (names.get(focusPlayer) ?? null) : null;

  return (
    <div className="space-y-4">
      <Scoreboard home={match.home.name} away={match.away.name} frame={current} />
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

      <div className="grid gap-4 lg:grid-cols-2">
        <section
          aria-labelledby="shots-title"
          className="space-y-2 rounded-board border border-line bg-slate p-4"
        >
          <h2 id="shots-title" className="text-lg">
            {R.shotsTitle}
          </h2>
          <ShotMap rows={shots} crop="full" />
          <p className="text-sm text-chalk-2">{R.shotsCaveat}</p>
        </section>
        <section
          aria-labelledby="xg-title"
          className="space-y-2 rounded-board border border-line bg-slate p-4"
        >
          <h2 id="xg-title" className="text-lg">
            {R.xgTitle}
          </h2>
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
          <h2 id="momentum-title" className="text-lg">
            {R.momentumTitle}
          </h2>
          {view.some((f) => f.momentum !== null) || view.length === 0 ? (
            <MomentumChart points={momentum} names={teamNames} />
          ) : (
            <p className="text-sm text-chalk-2">{R.momentumUnavailable}</p>
          )}
        </section>
        <div className="space-y-4 rounded-board border border-line bg-slate p-4">
          <EventFeed
            frames={view}
            teamNames={teamNames}
            focusActive={focusPlayer !== null}
            names={names}
          />
        </div>
        <section
          aria-labelledby="network-title"
          className="space-y-2 rounded-board border border-line bg-slate p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="network-title" className="text-lg">
              {R.networkTitle}
            </h2>
            <label className="flex items-center gap-2 text-sm">
              <span className="text-chalk-2">{R.networkTeam}</span>
              <Select value={networkSide} onChange={(e) => setNetworkSide(e.target.value as Side)}>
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
          <p className="text-sm text-chalk-2">
            {R.networkNote(TUNABLES.replay.passNetworkMinPasses.value)}
          </p>
        </section>
        <div className="space-y-4 rounded-board border border-line bg-slate p-4">
          <FocusPlayerSelect
            lineups={match.lineups}
            value={focusPlayer}
            onChange={setFocusPlayer}
            teamNames={teamNames}
          />
          <FocusTotals focus={focus} name={focusName} />
        </div>
        <div className="rounded-board border border-line bg-slate p-4 lg:col-span-2">
          <SubImpactPanel subs={latestSubImpact(view)} names={names} teamNames={teamNames} />
        </div>
      </div>
    </div>
  );
}
