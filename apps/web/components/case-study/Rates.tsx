/**
 * How often each method's picks were hits: a dot, its interval and the count in words, one row per
 * method, with and without shots side by side at one size; then every sensitivity check.
 *
 * Design position: one 0 to 100% scale, a row's figure always written out, and random's line
 * dashed and called a range of luck, since it is not an interval. The dashed pass mark belongs to
 * the main scoring only, the one the verdict was set on.
 */
import type { CaseStudy, CaseStudyRate } from '@/lib/api';
import { cn } from '@/components/ui/cn';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { mainRate, passMark } from './story';

const R = caseStudyStrings.rates;
const RULES: readonly CaseStudyRate['rule'][] = [
  'scoutlens',
  'goals_assists',
  'most_minutes',
  'random',
  'first_half_vaep',
];
const DOT: Record<CaseStudyRate['rule'], string> = {
  scoutlens: 'bg-magnet-red',
  goals_assists: 'bg-magnet-blue',
  most_minutes: 'bg-magnet-blue',
  random: 'bg-magnet-neutral',
  first_half_vaep: 'bg-magnet-blue',
};
const at = (share: number): string => `${Math.max(0, Math.min(1, share)) * 100}%`;

function Track({ rate, mark }: { rate: CaseStudyRate; mark: number | null }) {
  const name = caseStudyStrings.rules[rate.rule];
  const value = rate.rate ?? 0;
  const label =
    rate.rule === 'random'
      ? R.luck(value, rate.lo, rate.hi)
      : R.interval(name, value, rate.lo, rate.hi);
  return (
    <div role="img" aria-label={label} className="relative h-12 min-w-0">
      <span className="absolute inset-x-0 top-1/2 h-px bg-line" />
      {rate.lo !== null && rate.hi !== null && (
        <span
          className={cn(
            'absolute top-1/2 h-3 -translate-y-1/2 border-x-2 border-chalk',
            'after:absolute after:inset-x-0 after:top-1/2 after:border-t-2 after:border-chalk',
            rate.rule === 'random' && 'after:border-dashed',
          )}
          style={{ left: at(rate.lo), width: at(rate.hi - rate.lo) }}
        />
      )}
      {mark !== null && (
        <span
          data-part="pass-mark"
          className="absolute inset-y-0 border-l-2 border-dashed border-magnet-neutral"
          style={{ left: at(mark) }}
        />
      )}
      {rate.rate !== null && (
        <span
          className={cn(
            'absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-token ring-2 ring-board',
            DOT[rate.rule],
          )}
          style={{ left: at(value) }}
        />
      )}
    </div>
  );
}

function RateChart({
  study,
  view,
  title,
  note,
}: {
  study: CaseStudy;
  view: CaseStudyRate['view'];
  title: string;
  note: string;
}) {
  const mark = view === 'vaep' ? passMark(study) : null;
  const rows = RULES.flatMap((rule) => mainRate(study, rule, view) ?? []);
  const id = `case-rates-${view}`;
  return (
    <section aria-labelledby={id} data-view={view} className="min-w-0 space-y-2">
      <h4 id={id} className="text-lg font-semibold text-chalk">
        {title}
      </h4>
      <p className="text-sm text-chalk-2">{note}</p>
      <ul>
        {rows.map((rate) => (
          <li
            key={rate.rule}
            data-rule={rate.rule}
            className="grid grid-cols-[6.5rem_minmax(0,1fr)_5rem] items-center gap-x-3"
          >
            <span className="text-sm leading-tight text-chalk">
              {caseStudyStrings.rules[rate.rule]}
            </span>
            <Track rate={rate} mark={mark} />
            <span className="num text-right text-sm leading-tight text-chalk">
              {R.of(rate.hits, rate.picks)}
              {rate.rule === 'random' && <span className="block text-chalk-2"> {R.onAverage}</span>}
            </span>
          </li>
        ))}
      </ul>
      <div
        aria-hidden="true"
        className="grid grid-cols-[6.5rem_minmax(0,1fr)_5rem] gap-x-3 text-sm text-chalk-2"
      >
        <span className="col-start-2 flex justify-between">
          {R.scale.map((s) => (
            <span key={s}>{s}</span>
          ))}
        </span>
      </div>
      {mark !== null && (
        <p className="text-sm text-chalk-2">{R.passMark(study.verdict.hits_needed)}</p>
      )}
    </section>
  );
}

function Checks({ study }: { study: CaseStudy }) {
  const checks = [...new Set(study.rates.map((r) => r.check))];
  const rules = RULES.filter((rule) => study.rates.some((r) => r.rule === rule));
  const find = (check: CaseStudyRate['check'], view: CaseStudyRate['view'], rule: string) =>
    study.rates.find((r) => r.check === check && r.view === view && r.rule === rule);
  return (
    <details data-part="checks" className="border-y-2 border-line">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-chalk">
        {R.allChecks}
      </summary>
      <p className="pb-2 text-sm text-chalk-2">{R.checksNote}</p>
      {/* Wider than a phone, so the scroll area takes focus for arrow keys. */}
      <div tabIndex={0} role="group" aria-label={R.checksCaption} className="overflow-x-auto pb-3">
        <table className="w-full min-w-[34rem] text-left text-sm">
          <caption className="sr-only">{R.checksCaption}</caption>
          <thead className="text-chalk-2">
            <tr>
              <th scope="col" className="border-b border-line px-2 py-2 font-medium">
                {R.checkColumn}
              </th>
              {rules.map((rule) => (
                <th
                  key={rule}
                  scope="col"
                  className="border-b border-line px-2 py-2 text-right font-medium"
                >
                  {caseStudyStrings.rules[rule]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {checks.map((check) => (
              <tr key={check} className="border-t border-line">
                <th scope="row" className="px-2 py-2 font-medium text-chalk">
                  {caseStudyStrings.checks[check]}
                </th>
                {rules.map((rule) => {
                  const main = find(check, 'vaep', rule);
                  const other = find(check, 'vaep_no_shots', rule);
                  return (
                    <td key={rule} className="px-2 py-2 text-right text-chalk">
                      {main && other ? (
                        <>
                          {R.checkCell(main.hits, other.hits)}
                          <span className="block text-chalk-2">{R.checkOf(main.picks)}</span>
                        </>
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function Rates({ study }: { study: CaseStudy }) {
  const ranking = study.whole_ranking;
  const ahead = study.verdict.ahead_not_proven.map((rule) => caseStudyStrings.rulesInline[rule]);
  return (
    <div className="space-y-5">
      <h3 className="text-lg font-semibold text-chalk">{R.heading}</h3>
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
        <RateChart study={study} view="vaep" title={R.main} note={R.mainNote} />
        <RateChart study={study} view="vaep_no_shots" title={R.noShots} note={R.noShotsNote} />
      </div>
      <p className="max-w-prose text-sm text-chalk-2">{R.key}</p>
      {ahead.length > 0 && (
        <p className="max-w-prose text-base text-chalk">{R.aheadNotProven(ahead)}</p>
      )}
      <Checks study={study} />
      {ranking.r !== null && (
        <p className="max-w-prose text-base text-chalk">
          {R.correlation(ranking.n, ranking.r, ranking.lo, ranking.hi)}
        </p>
      )}
    </div>
  );
}
