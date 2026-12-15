import { AskAbout } from '@/components/ai/AskAbout';
import { TermInfo } from '@/components/ui/TermHint';
import type { MatchStats } from '@/lib/api';
import { strings } from '@/lib/strings';

const T = strings.replay.fullTime;

type Side = MatchStats['teams']['home'];

interface Row {
  key: string;
  label: string;
  /** Glossary key when the label is jargon. */
  term?: string;
  home: number | null;
  away: number | null;
  format: (v: number) => string;
}

const count = (v: number) => String(v);
const decimal = (v: number) => v.toFixed(2);
const percent = (v: number) => `${Math.round(v)}%`;

/** The stats the panel lists, in reading order: chances first, then the ball, then the rest. */
function rowsOf(home: Side, away: Side): Row[] {
  const r = T.rows;
  const row = (
    key: string,
    label: string,
    pick: (s: Side) => number | null,
    format: Row['format'],
    term?: string,
  ): Row => ({ key, label, home: pick(home), away: pick(away), format, ...(term ? { term } : {}) });
  return [
    row('xg', r.xg, (s) => s.xg, decimal, 'xg'),
    row('npxg', r.npxg, (s) => s.npxg, decimal, 'npxg'),
    row('shots', r.shots, (s) => s.shots, count),
    row('sot', r.shotsOnTarget, (s) => s.shots_on_target, count),
    row('big', r.bigChances, (s) => s.big_chances, count, 'big_chance'),
    row('poss', r.possession, (s) => s.possession_pct, percent, 'possession'),
    row('passes', r.passes, (s) => s.passes, count),
    row('passpct', r.passPct, (s) => s.pass_pct, percent),
    row('final', r.finalThird, (s) => s.final_third_passes, count),
    row('xt', r.xt, (s) => s.xt, decimal, 'xt'),
    row('def', r.defensive, (s) => s.tackles_interceptions, count),
    row('saves', r.saves, (s) => s.saves, count),
    row('corners', r.corners, (s) => s.corners, count),
    row('fouls', r.fouls, (s) => s.fouls, count),
    row('offsides', r.offsides, (s) => s.offsides, count),
  ];
}

/** Each side's share of the pair, 0 to 100; both zero or unknown draws no bar. */
function shares(home: number | null, away: number | null): [number, number] {
  if (home === null || away === null) return [0, 0];
  const total = Math.abs(home) + Math.abs(away);
  return total === 0 ? [0, 0] : [(Math.abs(home) / total) * 100, (Math.abs(away) / total) * 100];
}

/** A card as a small upright rectangle: yellow or red, with the count beside it as text. */
function CardCount({ kind, n, label }: { kind: 'yellow' | 'red'; n: number; label: string }) {
  return (
    <span className="num inline-flex items-center gap-1.5 text-base">
      <span
        aria-hidden="true"
        className={`inline-block h-4 w-3 rounded-sm ${kind === 'yellow' ? 'bg-magnet-yellow' : 'bg-danger'}`}
      />
      <span aria-hidden="true">{n}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/**
 * The whole match in about 15 team stats as two-sided bars: home (red) on the left, away (blue)
 * on the right, each bar the side's share of the pair. The numbers are the text, so a bar never
 * carries a value alone; a stat the data does not have says "n/a" rather than showing 0.
 */
export function FullTimeStats({
  stats,
  home,
  away,
  matchId,
}: {
  stats: MatchStats | null;
  home: string;
  away: string;
  matchId: number;
}) {
  if (!stats) {
    return (
      <section aria-labelledby="fulltime-title" className="space-y-2">
        <h2 id="fulltime-title" className="text-lg">
          {T.title}
        </h2>
        <p className="text-base text-chalk-2">{T.unavailable}</p>
      </section>
    );
  }
  const { home: h, away: a } = stats.teams;
  return (
    <section
      aria-labelledby="fulltime-title"
      data-testid="fulltime-stats"
      className="space-y-3 rounded-board border border-line bg-slate p-4"
    >
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h2 id="fulltime-title" className="text-lg">
            {T.title}
          </h2>
          <AskAbout
            cardId="full_time_stats"
            title={T.title}
            scope={{ view: 'match', id: matchId }}
          />
        </div>
        <p className="max-w-prose text-base text-chalk-2">{T.intro}</p>
      </div>
      <div
        aria-hidden="true"
        className="flex items-center justify-between gap-4 text-base font-semibold"
      >
        <span>{home}</span>
        <span>{away}</span>
      </div>
      <ul aria-label={T.sideLabel(home, away)} className="space-y-2.5">
        {rowsOf(h, a).map((r) => {
          const [hs, as] = shares(r.home, r.away);
          const hv = r.home === null ? T.na : r.format(r.home);
          const av = r.away === null ? T.na : r.format(r.away);
          return (
            <li key={r.key} data-testid="fulltime-row" aria-label={T.rowValue(r.label, hv, av)}>
              {/* The values read through the row's label; only the (i) is for the keyboard. */}
              <div className="num flex items-baseline justify-between gap-3 text-base">
                <span aria-hidden="true" className="w-14 shrink-0 font-semibold">
                  {hv}
                </span>
                <span className="flex min-w-0 flex-1 items-center justify-center text-center text-chalk-2">
                  <span aria-hidden="true">{r.label}</span>
                  {r.term && <TermInfo term={r.term} />}
                </span>
                <span aria-hidden="true" className="w-14 shrink-0 text-end font-semibold">
                  {av}
                </span>
              </div>
              <div aria-hidden="true" className="mt-1 grid grid-cols-2 gap-1">
                <div className="flex justify-end rounded-token bg-slate-2">
                  <div className="h-2 rounded-token bg-magnet-red" style={{ width: `${hs}%` }} />
                </div>
                <div className="flex rounded-token bg-slate-2">
                  <div className="h-2 rounded-token bg-magnet-blue" style={{ width: `${as}%` }} />
                </div>
              </div>
            </li>
          );
        })}
        <li data-testid="fulltime-cards" className="flex items-center justify-between gap-3 pt-1">
          <span className="flex items-center gap-3">
            <CardCount kind="yellow" n={h.yellow_cards} label={T.yellow(h.yellow_cards)} />
            <CardCount kind="red" n={h.red_cards} label={T.red(h.red_cards)} />
          </span>
          <span className="text-base text-chalk-2">{T.cardsLabel}</span>
          <span className="flex items-center gap-3">
            <CardCount kind="yellow" n={a.yellow_cards} label={T.yellow(a.yellow_cards)} />
            <CardCount kind="red" n={a.red_cards} label={T.red(a.red_cards)} />
          </span>
        </li>
      </ul>
      <p className="text-sm text-chalk-2">{T.possessionNote}</p>
    </section>
  );
}
