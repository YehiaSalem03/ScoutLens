'use client';

/** The shot map, the xG race and momentum: the figures up to the cursor, drawn. */
import { MomentumChart } from '@/components/replay/MomentumChart';
import { ShotMap } from '@/components/pitch/ShotMap';
import { XgTimeline } from '@/components/pitch/XgTimeline';
import { Term } from '@/components/ui/Term';
import type { ReplayFrame } from '@/lib/api';
import { strings } from '@/lib/strings';
import { ReplayAsk } from './ReplayAsk';
import type { momentumGoals, momentumSeries, shotRows, Side, xgSeries } from './replay-model';

const R = strings.replay;

export function ShotsPanel({ shots }: { shots: ReturnType<typeof shotRows> }) {
  return (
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
  );
}

export function XgPanel({
  series,
  hasXg,
}: {
  series: ReturnType<typeof xgSeries>;
  hasXg: boolean;
}) {
  return (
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
  );
}

export function MomentumPanel({
  frames: view,
  points: momentum,
  teamNames,
  goals,
}: {
  frames: readonly ReplayFrame[];
  points: ReturnType<typeof momentumSeries>;
  teamNames: Record<Side, string>;
  goals: ReturnType<typeof momentumGoals>;
}) {
  return (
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
  );
}
