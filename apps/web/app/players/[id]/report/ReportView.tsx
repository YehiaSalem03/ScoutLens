import type { ReactNode } from 'react';
import type { Card } from '@scoutlens/shared';
import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import { StatsBombLogo } from '@/components/layout/StatsBombLogo';
import { readRatings } from '@/components/profile/RatingCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { MagnetToken } from '@/components/ui/MagnetToken';
import { ShareButton } from '@/components/ui/ShareButton';
import type { ReportPayload } from '@/lib/api';
import { displayName } from '@/lib/format';
import { strings } from '@/lib/strings';
import { ForceLightTheme } from './ForceLightTheme';
import { compName } from './format';
import { MetricTable } from './MetricTable';
import { PrintButton } from './PrintButton';
import { ReportMap } from './ReportMap';

const T = strings.report;

// The sheet is laid out about 870px wide and scaled to A4's 186mm in print, a little inside it so
// the last glyph of a right-aligned figure is never clipped. Bars must print with
// background graphics off. The report carries its own attribution, so the app's footer stays out.
const SHEET_CSS = `@page { size: A4; margin: 12mm; }
.report-sheet { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
@media print {
  html, body { background: #fff !important; }
  #content { padding: 0 !important; }
  #content + footer { display: none !important; }
  .report-sheet { zoom: 0.8; width: 868px; max-width: none; margin: 0; background: #fff !important; }
}`;

/** The position rating in a line each; a player without one gets the reason. */
function ratingLines(card: Card): string[] {
  if (!card.has_data) return card.empty_reason ? [card.empty_reason] : [];
  return readRatings(card).map((r) =>
    [
      strings.rating.line(r.label, r.score, r.rank, r.pool),
      ...r.parts.flatMap((p) => (p.score === null ? [] : [strings.rating.part(p.label, p.score)])),
    ].join(' '),
  );
}

const MAP_IDS = ['shot_map', 'heatmap', 'shots_faced'] as const;
type MapId = (typeof MAP_IDS)[number];

/** The map the payload carries (or failed to build) for this position group. */
function mapId(report: ReportPayload): MapId {
  const sent = MAP_IDS.find(
    (id) => report.cards.some((c) => c.id === id) || report.failed_cards.includes(id),
  );
  return sent ?? 'shot_map';
}

/** Goals conceded from the shots on the map, only when the map holds all of them. */
function concededFrom(card: Card | null): number | null {
  if (!card || card.id !== 'shots_faced' || card.meta.truncated) return null;
  return card.rows.filter((r) => r.is_goal === true).length;
}

/**
 * The one-page scouting report (server component). It reads one payload and prints it, with no
 * client fetching, so what is on screen is what is in the PDF. A part that failed or is empty says
 * why in place; the attribution block (logo, credit, data window, date) is part of the page body
 * because licence section 1.4 requires it on the publication itself.
 */
export function ReportView({ report }: { report: ReportPayload }) {
  const { header, facts, data_window: win } = report;
  const card = (id: string) => report.cards.find((c) => c.id === id) ?? null;
  const metrics = card('report_metrics');
  const map = mapId(report);
  const mapCard = card(map);
  const rating = card('rating');
  const name = displayName(header);
  const comp = compName(report);
  const group = header.position_group;
  const identity = [
    header.team_name,
    header.role_label ?? (group ? strings.positions[group] : null),
    header.age_at_start === null ? null : T.age(Math.floor(header.age_at_start)),
  ].filter(Boolean);
  const played = [
    T.minutes(Math.round(header.minutes)),
    T.matches(header.matches),
    facts.np_goals === null ? null : T.npGoals(facts.np_goals),
    facts.assists === null ? null : T.assists(facts.assists),
  ].filter((p): p is string => p !== null);

  const part = (id: keyof typeof T.failedNames, c: Card | null, render: (c: Card) => ReactNode) =>
    report.failed_cards.includes(id) || !c ? (
      <p role="alert" className="text-base text-danger">
        {T.cardFailed(T.failedNames[id])}
      </p>
    ) : !c.has_data ? (
      <EmptyState className="py-4">{c.empty_reason ?? strings.card.noData}</EmptyState>
    ) : (
      render(c)
    );

  // A page of season totals has no percentile or range to explain.
  const ranked = metrics !== null && metrics.has_data && metrics.meta.mode !== 'totals';
  const estimated = metrics?.rows.some((r) => r.estimated === true) ?? false;

  const heading = () => {
    if (!metrics || !group) return T.figures;
    if (metrics.meta.mode === 'totals') return T.totals;
    const pool = Number(metrics.meta.pool_size ?? 0);
    return (metrics.meta.mode === 'estimated' ? T.estimates : T.against)(pool, T.peers[group]);
  };

  return (
    <article
      data-testid="report"
      data-demo="report-sheet"
      className="report-sheet mx-auto max-w-[878px] space-y-4 bg-board text-chalk"
    >
      <style>{SHEET_CSS}</style>
      <ForceLightTheme />
      <div className="space-y-2 print:hidden">
        <Breadcrumbs
          items={[
            { label: strings.nav.home, href: '/' },
            {
              label: name,
              href: `/players/${header.player_id}?comp=${encodeURIComponent(header.comp_season)}`,
            },
            { label: strings.shell.crumbReport },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <PrintButton />
          <ShareButton />
          <p className="text-sm text-chalk-2">{T.saveHint}</p>
        </div>
      </div>

      <header className="flex items-center gap-3 border-b-2 border-line pb-3">
        <MagnetToken name={name} tone="red" size="lg" label="" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 sm:flex-nowrap print:flex-nowrap">
            <h1 className="min-w-0 text-3xl font-extrabold leading-tight tracking-tight wrap-anywhere">
              {name}
            </h1>
            <p className="shrink-0 text-sm text-chalk-2">{T.title}</p>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <p className="text-base">{identity.join(', ')}</p>
            <p className="text-sm text-chalk-2">{comp}</p>
          </div>
          <ul className="num flex flex-wrap gap-x-5 text-sm text-chalk-2">
            {played.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      </header>

      <section aria-labelledby="r-summary">
        <h2 id="r-summary" className="sr-only">
          {T.summary}
        </h2>
        <dl className="space-y-1.5 text-base leading-snug">
          {report.summary.points.map((p) => (
            <div
              key={p.id}
              data-testid={`report-point-${p.id}`}
              className="sm:grid sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-x-3 print:grid print:grid-cols-[7.5rem_minmax(0,1fr)] print:gap-x-3"
            >
              <dt className="font-semibold">{T.points[p.id]}</dt>
              <dd>{p.text}</dd>
            </div>
          ))}
          {(rating || report.failed_cards.includes('rating')) && (
            <div
              data-testid="report-rating"
              className="sm:grid sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-x-3 print:grid print:grid-cols-[7.5rem_minmax(0,1fr)] print:gap-x-3"
            >
              <dt className="font-semibold">{strings.profile.cardTitles.rating}</dt>
              {rating ? (
                <dd>
                  {ratingLines(rating).map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                  {rating.has_data && (
                    <p className="text-sm text-chalk-2">{strings.rating.limits}</p>
                  )}
                </dd>
              ) : (
                <dd role="alert" className="text-danger">
                  {strings.rating.failed}
                </dd>
              )}
            </div>
          )}
        </dl>
      </section>

      <div className="grid gap-6 border-t-2 border-line pt-3 lg:grid-cols-[minmax(0,1fr)_18rem] print:grid-cols-[minmax(0,1fr)_18rem]">
        <section aria-labelledby="r-metrics" className="min-w-0 space-y-1">
          <h2 id="r-metrics" className="text-lg">
            {heading()}
          </h2>
          {part('report_metrics', metrics, (c) => (
            <MetricTable card={c} conceded={concededFrom(mapCard)} />
          ))}
        </section>

        <div className="min-w-0 space-y-4">
          <section aria-labelledby="r-map" className="break-inside-avoid space-y-1">
            <h2 id="r-map" className="text-lg">
              {T.maps[map]}
            </h2>
            <div className="mx-auto max-w-sm">
              {part(map, mapCard, (c) => (
                <ReportMap card={c} />
              ))}
            </div>
          </section>

          <section aria-labelledby="r-similar" className="break-inside-avoid space-y-1">
            <h2 id="r-similar" className="text-lg">
              {T.similar}
            </h2>
            {report.similar.rows.length === 0 ? (
              <EmptyState className="py-4">
                {/* The reason names the competition-season by its id; a reader needs its name. */}
                {report.similar.reason?.replace(header.comp_season, comp) ?? T.similarNone}
              </EmptyState>
            ) : (
              <ol className="text-sm leading-tight">
                {report.similar.rows.map((r) => (
                  <li key={`${r.player_id}-${r.comp_season}`} className="border-b border-line py-1">
                    <div className="flex justify-between gap-2">
                      <span className="min-w-0 font-medium">{displayName(r)}</span>
                      <span className="num shrink-0">{strings.similar.score(r.score)}</span>
                    </div>
                    <p className="text-chalk-2">
                      {[r.team_name, r.role_label].filter(Boolean).join(', ')}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>

      <footer
        data-testid="report-attribution"
        className="break-inside-avoid space-y-2 border-t-2 border-line pt-2 text-sm leading-snug text-chalk-2"
      >
        {ranked && (
          <p>
            <strong>{T.howToRead}</strong> {T.readingNote}
            {estimated && ` ${T.estimateNote}`}
          </p>
        )}
        <div className="flex items-center gap-3">
          <StatsBombLogo />
          <p>
            <a href={report.attribution.url} className="underline">
              {report.attribution.text}
            </a>
            . {strings.footer.modelNote}
          </p>
        </div>
        <p>
          <strong>{T.dataWindow}:</strong>{' '}
          {T.window(comp, win.matches_ingested, win.matches_claimed)}.{' '}
          {T.builtAt(win.data_version, win.built_at.slice(0, 10))}.{' '}
          {T.generated(new Date(report.generated_at).toISOString().slice(0, 10))}.
        </p>
      </footer>
    </article>
  );
}
