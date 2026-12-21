'use client';

import { m } from 'motion/react';
import type { Card } from '@scoutlens/shared';
import { TUNABLES } from '@scoutlens/shared';
import { PercentileBarsVisual } from '@/components/cards/visuals';
import { Fill } from '@/components/motion/Fill';
import { Ticker } from '@/components/motion/Ticker';
import { dur, ease } from '@/lib/motion';
import { strings } from '@/lib/strings';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { num } from './read';
import { styleLegend, styleNote, styleTermOf } from './StyleRanks';

/** The pitch is 120 yards long; a high turnover is won within `highTurnoverMetres` of the far goal. */
const PITCH_LENGTH = 120;
const grouped = (n: number) => n.toLocaleString('en-GB');

/**
 * A pitch seen from above with the zone where a high turnover is won shaded at the attacking end.
 * A diagram of the definition, not data: nothing on it is a position. The shaded zone sweeps in
 * from the goal line the first time it scrolls into view, and is simply there with reduced motion.
 */
function WonHighZone({ metres }: { metres: number }) {
  const T = strings.teams.pressing;
  const reduced = useReducedMotion();
  const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 0.5 } as const;
  // The box, not the zone, is what is watched for entering the screen: a zone collapsed to zero
  // width sits on the box's clipped edge, which the browser never reports as visible.
  const zone =
    'absolute inset-y-0 right-0 flex items-end justify-start border-l-2 border-dashed border-[var(--handle)] bg-[color-mix(in_srgb,var(--handle)_22%,transparent)]';
  const style = { width: `${(metres / PITCH_LENGTH) * 100}%` };
  const label = (
    <span className="num p-1 text-sm font-medium text-chalk">{T.zoneLabel(metres)}</span>
  );
  return (
    <figure data-testid="pressing-zone" className="space-y-1">
      <figcaption className="text-sm font-medium text-chalk">{T.zoneTitle}</figcaption>
      <m.div
        className="relative aspect-[120/72] w-full max-w-md overflow-hidden rounded-board bg-slate-2"
        initial="hidden"
        whileInView="shown"
        viewport={{ once: true, amount: 0.6 }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 120 72"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full text-line-strong"
        >
          <rect x="0.5" y="0.5" width="119" height="71" rx="1" {...line} />
          <path d="M60 0.5v71" {...line} />
          <circle cx="60" cy="36" r="9" {...line} />
          <rect x="0.5" y="14" width="16" height="44" {...line} />
          <rect x="0.5" y="26" width="5.5" height="20" {...line} />
          <rect x="103.5" y="14" width="16" height="44" {...line} />
          <rect x="114" y="26" width="5.5" height="20" {...line} />
        </svg>
        {reduced ? (
          <span aria-hidden="true" className={zone} style={style}>
            {label}
          </span>
        ) : (
          <m.span
            aria-hidden="true"
            data-reveal=""
            className={`${zone} origin-right`}
            style={style}
            variants={{ hidden: { scaleX: 0 }, shown: { scaleX: 1 } }}
            transition={{ duration: dur.slow, ease: ease.chalk }}
          >
            {label}
          </m.span>
        )}
      </m.div>
      <p aria-hidden="true" className="flex max-w-md justify-between text-sm text-chalk-2">
        <span>{T.ownGoal}</span>
        <span>{T.attackGoal}</span>
      </p>
      <p className="sr-only">{T.zoneDiagram(metres)}</p>
    </figure>
  );
}

/**
 * High turnovers as a two-bar funnel on one scale: every high turnover the team won this season,
 * and the share of them that ended in a shot. Counts and the share come from the card's one KPI.
 */
function Funnel({ total, shots, share }: { total: number; shots: number; share: number }) {
  const T = strings.teams.pressing;
  const pct = Math.round(100 * share);
  return (
    <div data-testid="pressing-funnel" className="space-y-2">
      <p className="text-sm font-medium text-chalk">{T.funnelTitle}</p>
      <div aria-hidden="true" className="space-y-2">
        <div>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-chalk-2">{T.totalLabel}</span>
            <span className="num font-medium text-chalk">
              <Ticker value={total} format={grouped} options={{ useGrouping: true }} />
            </span>
          </div>
          <span className="mt-1 block h-3 rounded-token bg-slate-2">
            <Fill pct={100} animate className="block h-3 rounded-token bg-chart-2" />
          </span>
        </div>
        <div>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-chalk-2">{T.shotLabel}</span>
            <span className="num font-medium text-chalk">
              <Ticker value={shots} format={grouped} options={{ useGrouping: true }} />
              <span className="ms-2 text-chalk-2">
                <Ticker
                  value={pct}
                  suffix="%"
                  options={{ maximumFractionDigits: 0 }}
                  className="text-chalk"
                />{' '}
                {T.shareLabel}
              </span>
            </span>
          </div>
          <span className="mt-1 block h-3 rounded-token bg-slate-2">
            <Fill pct={100 * share} animate className="block h-3 rounded-token bg-chart-1" />
          </span>
        </div>
      </div>
      <p className="sr-only">{T.funnelSummary(total, shots, pct)}</p>
    </div>
  );
}

/**
 * The Pressing card: where a high turnover is won, what those turnovers led to, then the team's
 * league rank on PPDA and per-match high turnovers. A team that never won a high turnover has no
 * funnel, only the rank bars and the card's own insight line.
 */
export function PressingCard({ card }: { card: Card }) {
  const T = strings.teams.pressing;
  const kpi = card.kpis.find((k) => k.id === 'high_turnover_shot_share');
  const total = num(kpi?.high_turnovers);
  const shots = num(kpi?.high_turnover_shots);
  const share = num(kpi?.value);
  return (
    <div data-testid="pressing-card" className="space-y-4">
      <WonHighZone metres={TUNABLES.team.highTurnoverMetres.value} />
      {total !== null && shots !== null && share !== null && (
        <Funnel total={total} shots={shots} share={share} />
      )}
      <div className="space-y-2">
        <p className="text-sm font-medium text-chalk">{T.perMatchTitle}</p>
        <PercentileBarsVisual
          card={card}
          rank
          animate
          term={styleTermOf}
          note={styleNote}
          legend={styleLegend(card)}
        />
      </div>
    </div>
  );
}
