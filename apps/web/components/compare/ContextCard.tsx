import { metricById, type Card } from '@scoutlens/shared';
import { MagnetToken } from '@/components/ui/MagnetToken';
import { Term } from '@/components/ui/Term';
import { strings } from '@/lib/strings';
import { useScrollRegion } from '@/lib/use-scroll-region';
import { MAGNET_TONES } from './tones';

type State = 'winning' | 'drawing' | 'losing';
const STATES: readonly State[] = ['winning', 'drawing', 'losing'];

export interface PlayerContextView {
  playerId: number;
  name: string;
  apps: number;
  starts: number;
  teamMatches: number;
  missed: number;
  injurySubs: number;
  minutesShare: number | null;
  ageAtStart: number | null;
  penalties: number;
  npxgShare: number | null;
  shotsShare: number | null;
  /** Minutes he has played in the competition-season. */
  minutes: number | null;
  smallSample: string[];
  /** metric id -> minutes it needs before its per 90 is reliable, for each `smallSample` id. */
  smallSampleNeed: Record<string, number>;
  state: Record<State, Record<string, number | null>>;
  stateMinutes: Record<State, number>;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
const pct = (v: number | null): number | null => (v === null ? null : Math.round(v * 100));

/** The players of the context card, in the order the API read them; a player with no facts has no entry. */
export function readContexts(card: Card): PlayerContextView[] {
  const players = card.meta.players;
  if (!Array.isArray(players)) return [];
  return players.flatMap((p: unknown) => {
    const r = rec(p);
    const c = rec(r.context);
    if (typeof r.player_id !== 'number' || typeof r.name !== 'string' || !('apps' in c)) return [];
    const stateOf = (key: string) =>
      Object.fromEntries(
        STATES.map((s) => [
          s,
          Object.fromEntries(
            Object.entries(rec(rec(c[key])[s])).map(([id, v]) => [id, num(v)]),
          ) as Record<string, number | null>,
        ]),
      ) as Record<State, Record<string, number | null>>;
    return [
      {
        playerId: r.player_id,
        name: r.name,
        apps: num(c.apps) ?? 0,
        starts: num(c.starts) ?? 0,
        teamMatches: num(c.team_matches) ?? 0,
        missed: num(c.missed) ?? 0,
        injurySubs: num(c.injury_subs) ?? 0,
        minutesShare: num(c.minutes_share),
        ageAtStart: num(c.age_at_start),
        penalties: num(c.penalties) ?? 0,
        npxgShare: num(c.npxg_share),
        shotsShare: num(c.shots_share),
        minutes: num(r.minutes),
        smallSampleNeed: Object.fromEntries(
          Object.entries(rec(c.small_sample_need)).flatMap(([id, v]) =>
            typeof v === 'number' ? [[id, v]] : [],
          ),
        ),
        smallSample: Array.isArray(c.small_sample)
          ? c.small_sample.filter((x): x is string => typeof x === 'string')
          : [],
        state: stateOf('state'),
        stateMinutes: Object.fromEntries(
          STATES.map((s) => [s, num(rec(c.state_minutes)[s]) ?? 0]),
        ) as Record<State, number>,
      },
    ];
  });
}

/** Each fact as one plain sentence; absent data is said in words, never filled in. */
export function contextFacts(p: PlayerContextView): string[] {
  const C = strings.compare.context;
  const facts = [C.availability(p.apps, p.teamMatches, p.starts, p.missed, p.injurySubs)];
  const minutes = pct(p.minutesShare);
  if (minutes !== null) facts.push(C.minutesShare(minutes));
  const npxg = pct(p.npxgShare);
  const shots = pct(p.shotsShare);
  if (npxg !== null || shots !== null) facts.push(C.teamShare(npxg, shots));
  if (p.ageAtStart !== null) facts.push(C.age(p.ageAtStart));
  facts.push(C.penalties(p.penalties));
  return facts;
}

/** The per-player small-sample line, in plain words with the minutes; null when nothing is thin. */
export function smallSampleNote(p: PlayerContextView): string | null {
  if (p.smallSample.length === 0) return null;
  const items = p.smallSample.map((id) => ({
    label: metricById(id)?.label ?? id,
    need: p.smallSampleNeed[id] ?? null,
  }));
  return strings.compare.context.smallSample(items, p.minutes);
}

/** The shared line for metrics a single season cannot settle (the same for every player). */
export function luckHeavyNote(card: Card): string | null {
  const ids = Array.isArray(card.meta.luck_heavy)
    ? card.meta.luck_heavy.filter((x): x is string => typeof x === 'string')
    : [];
  if (ids.length === 0) return null;
  return strings.compare.context.luckHeavy(ids.map((id) => metricById(id)?.label ?? id));
}

function StateTable({ p }: { p: PlayerContextView }) {
  const C = strings.compare.context;
  const ids = Object.keys(p.state.winning);
  const scrollRegion = useScrollRegion(C.stateTitle);
  if (ids.length === 0) return null;
  return (
    <div {...scrollRegion} className="overflow-x-auto">
      <table className="num w-full text-left text-sm">
        <caption className="pb-1 text-left text-sm text-chalk-2">
          {C.stateTitle}. {C.stateNote}
        </caption>
        <thead>
          <tr className="border-b border-line text-chalk-2">
            <th scope="col" className="py-1 pr-2 font-medium">
              {C.stateMetric}
            </th>
            {STATES.map((s) => (
              <th key={s} scope="col" className="px-2 py-1 text-right font-medium">
                {C.stateHead(C.states[s] ?? s, p.stateMinutes[s])}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ids.map((id) => (
            <tr key={id} className="border-b border-line last:border-0">
              <th scope="row" className="py-1 pr-2 font-normal text-chalk">
                {metricById(id)?.label ?? id}
              </th>
              {STATES.map((s) => {
                const v = p.state[s][id];
                return (
                  <td key={s} className="px-2 py-1 text-right text-chalk">
                    {v === null || v === undefined ? strings.profile.notAvailable : v.toFixed(2)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * "Context the stats don't show": one block per player with availability, sample size, team role
 * and the game-state split, every fact in words. A player the API had no facts for says so.
 */
export function ContextCard({ card }: { card: Card }) {
  const C = strings.compare.context;
  const contexts = readContexts(card);
  const luckHeavy = luckHeavyNote(card);
  const players = Array.isArray(card.meta.players)
    ? (card.meta.players as { player_id?: number; name?: string }[])
    : [];
  return (
    <div className="space-y-4">
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {players.map((pl, i) => {
          const ctx = contexts.find((c) => c.playerId === pl.player_id);
          return (
            <section
              key={pl.player_id ?? i}
              aria-label={pl.name}
              data-testid="context-player"
              className="min-w-0 space-y-3"
            >
              <h3 className="flex items-center gap-2 text-lg font-semibold text-chalk">
                <span aria-hidden="true">
                  <MagnetToken name={pl.name ?? ''} tone={MAGNET_TONES[i] ?? 'neutral'} size="sm" />
                </span>
                {pl.name}
              </h3>
              {ctx ? (
                <>
                  <ul className="space-y-1 text-base text-chalk">
                    {contextFacts(ctx).map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                    <li>
                      <Term id="small_sample">{smallSampleNote(ctx) ?? C.enoughSample}</Term>
                    </li>
                  </ul>
                  <StateTable p={ctx} />
                </>
              ) : (
                <p className="text-sm text-chalk-2">{C.missing}</p>
              )}
            </section>
          );
        })}
      </div>
      {luckHeavy && (
        <p className="text-base text-chalk" data-testid="luck-heavy">
          <Term id="luck_heavy">{luckHeavy}</Term>
        </p>
      )}
    </div>
  );
}
