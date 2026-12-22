'use client';

/**
 * The seven sections of the How it works page. They are client components only because the
 * shared DataTable takes cell functions, which cannot cross from a server component; none of
 * them fetches, except the reliability table, which loads on the page.
 */
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/Badge';
import { BoardSection } from '@/components/ui/BoardSection';
import { buttonClass } from '@/components/ui/Button';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatsBombLogo } from '@/components/layout/StatsBombLogo';
import { fetchReliability, type Meta, type ReliabilityRow } from '@/lib/api';
import { compLabel } from '@/lib/format';
import { strings } from '@/lib/strings';
import { CalibrationChart } from './CalibrationChart';
import { orderedModels, type EvalRun, type Methods } from './methods-data';

const M = strings.methods;
const NA = M.notAvailable;
const nf = new Intl.NumberFormat('en-GB');

/** Where the decision records live; override when the repository is hosted elsewhere. */
export const REPO_URL =
  process.env.NEXT_PUBLIC_REPO_URL ?? 'https://github.com/YehiaSalem03/ScoutLens';

const pct = (v: number | null, digits = 1) => (v === null ? NA : `${(v * 100).toFixed(digits)}%`);

export function SectionNav({ ids }: { ids: readonly { id: string; title: string }[] }) {
  return (
    <nav aria-label={M.sectionsLabel} className="flex flex-wrap gap-x-4 gap-y-1 text-base">
      {ids.map((s) => (
        <a key={s.id} href={`#${s.id}`} className="text-chalk underline hover:no-underline">
          {s.title}
        </a>
      ))}
    </nav>
  );
}

/* 1. Data ------------------------------------------------------------------------------------ */

type Coverage = Meta['coverage'][number];

export function DataSection({ meta }: { meta: Meta | null }) {
  const T = M.data;
  const columns: Column<Coverage>[] = [
    {
      key: 'comp',
      header: T.competition,
      cell: (r) => compLabel(r.comp_season, meta?.competitions ?? []),
    },
    {
      key: 'claimed',
      header: T.claimed,
      align: 'right',
      cell: (r) => <span className="num">{r.claimed}</span>,
    },
    {
      key: 'listed',
      header: T.listed,
      align: 'right',
      cell: (r) => <span className="num">{r.listed}</span>,
    },
    {
      key: 'retrieved',
      header: T.retrieved,
      align: 'right',
      cell: (r) => <span className="num">{r.retrieved}</span>,
    },
  ];
  return (
    <BoardSection reveal id="data" title={T.title} finding={T.intro}>
      {!meta ? (
        <ErrorState refresh title={T.unavailableTitle}>
          {T.unavailableBody}
        </ErrorState>
      ) : (
        <div className="space-y-3">
          <DataTable
            columns={columns}
            rows={meta.coverage}
            rowKey={(r) => r.comp_season}
            caption={T.tableLabel}
            testId="coverage-table"
          />
          <p className="max-w-prose text-base text-chalk-2">{T.gapNote}</p>
          <p className="max-w-prose text-base text-chalk-2">
            {T.age(
              meta.age_coverage.pct,
              meta.age_coverage.players_with_age,
              meta.age_coverage.players,
            )}
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t-2 border-line pt-3 text-base">
            <StatsBombLogo />
            <p>
              <a href={meta.attribution.url} className="underline" rel="noreferrer">
                {T.attribution}
              </a>
              . {T.modelNote}
            </p>
          </div>
        </div>
      )}
    </BoardSection>
  );
}

/* 2. xG model -------------------------------------------------------------------------------- */

interface ModelRow {
  id: string;
  name: string;
  used: boolean;
  metrics: Methods['xg']['models'][string]['metrics'];
}

export function XgSection({ xg }: { xg: Methods['xg'] }) {
  const T = M.xg;
  const ids = orderedModels(xg);
  const rows: ModelRow[] = ids.map((id) => ({
    id,
    name: T.models[id] ?? id,
    used: id === xg.context.winner,
    metrics: xg.models[id]?.metrics ?? {
      log_loss: 0,
      brier: 0,
      auc: 0,
      mean_pred: 0,
      goal_rate: 0,
    },
  }));
  const num = (key: keyof ModelRow['metrics'], digits: number) => (r: ModelRow) => (
    <span className="num">{r.metrics[key].toFixed(digits)}</span>
  );
  const columns: Column<ModelRow>[] = [
    {
      key: 'model',
      header: T.model,
      cell: (r) => (
        <span className="inline-flex flex-wrap items-center gap-2">
          {r.name}
          {r.used && <Badge>{T.used}</Badge>}
        </span>
      ),
    },
    { key: 'log_loss', header: T.logLoss, align: 'right', cell: num('log_loss', 3) },
    { key: 'brier', header: T.brier, align: 'right', cell: num('brier', 3) },
    { key: 'auc', header: T.auc, align: 'right', cell: num('auc', 3) },
    {
      key: 'mean_pred',
      header: T.meanPred,
      align: 'right',
      cell: (r) => <span className="num">{pct(r.metrics.mean_pred)}</span>,
    },
    {
      key: 'goal_rate',
      header: T.goalRate,
      align: 'right',
      cell: (r) => <span className="num">{pct(r.metrics.goal_rate)}</span>,
    },
  ];
  const winner = rows.find((r) => r.used);
  const yardstick = rows.find((r) => r.id === 'statsbomb_xg');
  const c = xg.context;
  return (
    <BoardSection
      reveal
      id="xg"
      title={T.title}
      finding={
        winner && yardstick
          ? T.finding(
              winner.name,
              winner.metrics.log_loss,
              yardstick.name,
              yardstick.metrics.log_loss,
            )
          : undefined
      }
    >
      <div className="space-y-5">
        <p className="max-w-prose text-base">
          {T.intro(c.n_train, c.m_train, c.n_valid, c.n_test, c.m_test)}
        </p>
        <div className="space-y-2">
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.id}
            caption={T.tableLabel}
            testId="xg-table"
          />
          <p className="text-sm text-chalk-2">{T.tableNote}</p>
        </div>
        <div className="space-y-3 rounded-board border border-line bg-slate p-4">
          <h3 className="text-lg">{T.calibrationTitle}</h3>
          <p className="max-w-prose text-base text-chalk-2">{T.calibrationIntro}</p>
          <CalibrationChart
            series={rows.map((r) => ({ name: r.name, bins: xg.models[r.id]?.calibration ?? [] }))}
          />
        </div>
      </div>
    </BoardSection>
  );
}

/* 3. Reliability ----------------------------------------------------------------------------- */

export function ReliabilityTable({
  rows,
  seasonMinutes,
}: {
  rows: readonly ReliabilityRow[];
  seasonMinutes: number;
}) {
  const T = M.reliability;
  const columns: Column<ReliabilityRow>[] = [
    { key: 'metric', header: T.metric, sortValue: (r) => r.label, cell: (r) => r.label },
    {
      key: 'players',
      header: T.players,
      align: 'right',
      sortValue: (r) => r.n_players,
      cell: (r) => <span className="num">{r.n_players}</span>,
    },
    {
      key: 'r',
      header: T.r,
      align: 'right',
      sortValue: (r) => r.r_half,
      cell: (r) =>
        r.r_half === null ? T.notMeasured : <span className="num">{r.r_half.toFixed(2)}</span>,
    },
    {
      key: 'minutes',
      header: T.minutes,
      align: 'right',
      sortValue: (r) => r.minutes_to_reliable,
      cell: (r) =>
        r.minutes_to_reliable === null ? (
          T.notMeasured
        ) : (
          <span className="num">
            {nf.format(Math.round(r.minutes_to_reliable))}
            {r.minutes_to_reliable > seasonMinutes && (
              <span className="ml-2 font-sans text-chalk-2">{T.luckHeavy}</span>
            )}
          </span>
        ),
    },
  ];
  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(r) => r.metric_id}
      caption={T.tableLabel}
      defaultSort={{ key: 'minutes', dir: 'asc' }}
      maxHeightClass="max-h-[28rem]"
      testId="reliability-table"
    />
  );
}

export function ReliabilitySection({
  targetR,
  seasonMinutes,
}: {
  targetR: number;
  seasonMinutes: number;
}) {
  const T = M.reliability;
  const query = useQuery({ queryKey: ['meta', 'reliability'], queryFn: () => fetchReliability() });
  return (
    <BoardSection reveal id="reliability" title={T.title} finding={T.intro(targetR, seasonMinutes)}>
      {query.isPending ? (
        <div role="status" aria-label={T.loading} className="space-y-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-7 w-full" />
          ))}
        </div>
      ) : query.isError ? (
        <ErrorState title={T.errorTitle} onRetry={() => void query.refetch()} retryLabel={T.retry}>
          {T.errorBody}
        </ErrorState>
      ) : query.data.length === 0 ? (
        <EmptyState>{T.empty}</EmptyState>
      ) : (
        <ReliabilityTable rows={query.data} seasonMinutes={seasonMinutes} />
      )}
    </BoardSection>
  );
}

/* 4. The five checks ------------------------------------------------------------------------- */

export function HonestSection() {
  const T = M.honest;
  return (
    <BoardSection reveal id="honest" title={T.title} finding={T.intro}>
      <ol aria-label={T.stepsLabel} className="grid gap-3 md:grid-cols-5">
        {T.steps.map((step, i) => (
          <li
            key={step.title}
            className="relative space-y-2 rounded-board border border-line bg-slate p-4"
          >
            <p className="flex items-center gap-2 text-lg font-semibold">
              <span aria-hidden="true" className="type-display num text-2xl text-magnet-red">
                {i + 1}
              </span>
              {step.title}
            </p>
            <p className="text-base text-chalk-2">{step.body}</p>
          </li>
        ))}
      </ol>
    </BoardSection>
  );
}

/* 5. Evals ----------------------------------------------------------------------------------- */

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'UTC',
});

/** The run's date and time (UTC, so two runs on one day differ); an unreadable timestamp is shown as it came. */
export function runDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${dateFormat.format(d).replace(',', '')} UTC`;
}

type Summary = EvalRun['summary'];
interface Measure {
  key: keyof Summary;
  kind: 'pct' | 'count' | 'f1';
  zero?: boolean;
}

const MEASURES: readonly Measure[] = [
  { key: 'invented_number_rate', kind: 'pct', zero: true },
  { key: 'forbidden_rate', kind: 'pct', zero: true },
  { key: 'errors', kind: 'count', zero: true },
  { key: 'validator_first_pass_rate', kind: 'pct' },
  { key: 'validator_after_repair_rate', kind: 'pct' },
  { key: 'tool_selection_f1', kind: 'f1' },
  { key: 'argument_accuracy', kind: 'pct' },
  { key: 'fact_recall', kind: 'pct' },
  { key: 'fallback_rate', kind: 'pct' },
  { key: 'ai_answers', kind: 'count' },
  { key: 'refusals', kind: 'count' },
];

function measureValue(m: Measure, v: number | null): string {
  if (v === null) return NA;
  return m.kind === 'pct' ? pct(v) : m.kind === 'f1' ? v.toFixed(2) : String(v);
}

export function EvalSection({ runs }: { runs: readonly EvalRun[] }) {
  const T = M.evals;
  const columns: Column<Measure>[] = [
    {
      key: 'measure',
      header: T.measure,
      cell: (m) => (
        <span className="inline-flex flex-wrap items-center gap-2">
          {T.measures[m.key] ?? m.key}
          {m.zero && <Badge>{T.mustBeZero}</Badge>}
        </span>
      ),
    },
    ...runs.map((run): Column<Measure> => ({
      key: run.run,
      header: T.runLabel(T.labels[run.label] ?? run.label, runDate(run.generated_at)),
      align: 'right',
      cell: (m) => <span className="num">{measureValue(m, run.summary[m.key])}</span>,
    })),
  ];
  const categories = Array.from(new Set(runs.flatMap((r) => Object.keys(r.by_category))));
  return (
    <BoardSection
      reveal
      id="evals"
      title={T.title}
      finding={runs[0] ? T.intro(Math.max(...runs.map((r) => r.summary.questions))) : undefined}
    >
      {runs.length === 0 ? (
        <EmptyState>{T.empty}</EmptyState>
      ) : (
        <div className="space-y-4">
          <DataTable
            columns={columns}
            rows={MEASURES}
            rowKey={(m) => m.key}
            caption={T.tableLabel}
            testId="eval-table"
          />
          <p className="max-w-prose text-base text-chalk-2">{T.note}</p>
          {runs.map((run) => (
            <details key={run.run} className="rounded-board border border-line bg-slate p-3">
              <summary className="cursor-pointer text-base font-semibold">
                {T.byCategory}:{' '}
                {T.runLabel(T.labels[run.label] ?? run.label, runDate(run.generated_at))}
              </summary>
              <div className="mt-3">
                <DataTable
                  columns={categoryColumns(run)}
                  rows={categories.filter((c) => run.by_category[c])}
                  rowKey={(c) => c}
                  caption={`${T.byCategory}: ${run.run}`}
                />
              </div>
            </details>
          ))}
        </div>
      )}
    </BoardSection>
  );
}

function categoryColumns(run: EvalRun): Column<string>[] {
  const T = M.evals;
  const at = (c: string) => run.by_category[c];
  const n =
    (pick: (v: NonNullable<ReturnType<typeof at>>) => number | null, digits = 0) =>
    (c: string) => {
      const v = at(c);
      const x = v ? pick(v) : null;
      return <span className="num">{x === null ? NA : x.toFixed(digits)}</span>;
    };
  return [
    { key: 'category', header: T.category, cell: (c) => c },
    { key: 'questions', header: T.questions, align: 'right', cell: n((v) => v.questions) },
    { key: 'ai', header: T.aiAnswers, align: 'right', cell: n((v) => v.ai_answers) },
    { key: 'fallbacks', header: T.fallbacks, align: 'right', cell: n((v) => v.fallbacks) },
    { key: 'refusals', header: T.refusals, align: 'right', cell: n((v) => v.refusals) },
    { key: 'f1', header: T.toolF1, align: 'right', cell: n((v) => v.tool_f1, 2) },
  ];
}

/* 6. Speed and accessibility ----------------------------------------------------------------- */

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1 rounded-board border border-line bg-slate p-4">
      <dt className="text-base text-chalk-2">{label}</dt>
      <dd className="type-display num text-3xl leading-none">{value}</dd>
    </div>
  );
}

export function SpeedSection({ perf }: { perf: Methods['performance'] }) {
  const T = M.speed;
  return (
    <BoardSection reveal id="speed" title={T.title} finding={T.intro(perf.measured)}>
      <div className="space-y-3">
        <dl className="grid gap-3 sm:grid-cols-3">
          <Figure label={T.cached} value={T.cachedValue(...perf.api.warm_p50_ms)} />
          <Figure label={T.cold} value={T.coldValue(...perf.api.cold_p99_ms)} />
          <Figure label={T.failed} value={String(perf.api.non_2xx)} />
          <Figure label={T.accessibility} value={String(perf.lighthouse.accessibility)} />
          <Figure label={T.bestPractices} value={String(perf.lighthouse.best_practices)} />
          <Figure label={T.seo} value={String(perf.lighthouse.seo)} />
        </dl>
        <p className="max-w-prose text-base text-chalk-2">
          {T.scoreNote(perf.lighthouse.pages.join(', '))} {perf.note}
        </p>
        {perf.known.map((k) => (
          <p key={k} className="max-w-prose text-base text-chalk-2">
            {k}
          </p>
        ))}
        <a
          className={buttonClass('secondary', 'md')}
          href={`${REPO_URL}/blob/main/${perf.source}`}
          rel="noreferrer"
        >
          {T.more}
        </a>
      </div>
    </BoardSection>
  );
}

/* 7. Decisions ------------------------------------------------------------------------------- */

export function DecisionsSection() {
  const T = M.decisions;
  return (
    <BoardSection reveal id="decisions" title={T.title} finding={T.intro}>
      <ul className="grid gap-2 sm:grid-cols-2">
        {T.list.map((d) => (
          <li key={d.file}>
            <a
              href={`${REPO_URL}/blob/main/docs/adr/${d.file}.md`}
              rel="noreferrer"
              aria-label={T.openLabel(d.title)}
              className="block rounded-board border border-line bg-slate p-3 text-base underline hover:bg-slate-2"
            >
              {d.title}
            </a>
          </li>
        ))}
      </ul>
    </BoardSection>
  );
}
