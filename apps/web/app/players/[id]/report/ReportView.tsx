import type { ReactNode } from 'react';
import type { Card } from '@scoutlens/shared';
import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import { HighlightCards } from '@/components/profile/HighlightCards';
import { StatsBombLogo } from '@/components/layout/StatsBombLogo';
import { RadarCard, ShotMapCard } from '@/components/pitch/cards';
import { MagnetToken } from '@/components/ui/MagnetToken';
import { EmptyState } from '@/components/ui/EmptyState';
import type { ReportPayload } from '@/lib/api';
import { displayName } from '@/lib/format';
import { strings } from '@/lib/strings';
import { ForceLightTheme } from './ForceLightTheme';
import { PrintButton } from './PrintButton';

// The report carries its own attribution block, so the app's footer and padding stay out of the PDF.
const A4_PAGE_CSS =
  '@page { size: A4; margin: 12mm; } @media print { html, body { background: #fff !important; } #content { padding: 0 !important; } #content + footer { display: none !important; } }';

/**
 * The printable player report (server component). Design position: it reads one payload and
 * prints it, with no client fetching, so what is on screen is what is in the PDF. A card that
 * failed or is empty says why in place; the attribution block (logo, credit, data window,
 * generation date) is part of the page body, not the app footer, because licence section 1.4
 * requires it on the publication itself.
 */
export function ReportView({ report }: { report: ReportPayload }) {
  const T = strings.report;
  const { header, data_window: win } = report;
  const card = (id: string) => report.cards.find((c) => c.id === id) ?? null;
  const highlights = card('highlights');
  const radar = card('radar');
  const shots = card('shot_map');
  const generated = new Date(report.generated_at).toISOString().slice(0, 10);
  const windowName =
    [win.competition_name, win.season_name].filter(Boolean).join(' ') || win.comp_season;

  const body = (id: string, c: Card | null, render: (c: Card) => ReactNode) =>
    report.failed_cards.includes(id) || !c ? (
      <p role="alert" className="text-base text-danger">
        {T.cardFailed(id)}
      </p>
    ) : !c.has_data ? (
      <EmptyState>{c.empty_reason ?? strings.card.noData}</EmptyState>
    ) : (
      render(c)
    );

  return (
    <article data-testid="report" className="mx-auto max-w-[190mm] space-y-6 bg-board text-chalk">
      <style>{A4_PAGE_CSS}</style>
      <ForceLightTheme />
      <div className="flex items-center justify-between print:hidden">
        <Breadcrumbs
          items={[
            { label: strings.nav.home, href: '/' },
            {
              label: displayName(header),
              href: `/players/${header.player_id}?comp=${encodeURIComponent(header.comp_season)}`,
            },
            { label: strings.shell.crumbReport },
          ]}
        />
        <PrintButton />
      </div>

      <header className="flex items-center gap-4 border-b-2 border-line pb-4">
        <MagnetToken name={displayName(header)} tone="red" size="lg" label="" />
        <div className="min-w-0 space-y-1">
          <p className="text-base text-chalk-2">{T.title}</p>
          <h1 className="text-4xl font-extrabold leading-none tracking-tight">
            {displayName(header)}
          </h1>
          <p className="text-base text-chalk-2">
            {[
              header.team_name,
              header.position_group ? strings.positions[header.position_group] : null,
              windowName,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </header>

      <section aria-labelledby="r-summary" className="break-inside-avoid space-y-1">
        <h2 id="r-summary" className="text-xl">
          {T.summary}
        </h2>
        {report.summary.sentences.map((s) => (
          <p key={s} className="text-base">
            {s}
          </p>
        ))}
      </section>

      <HighlightCards bare card={highlights} failed={report.failed_cards.includes('highlights')} />

      <section aria-labelledby="r-radar" className="break-inside-avoid space-y-2">
        <h2 id="r-radar" className="text-xl">
          {T.radar}
        </h2>
        {body('radar', radar, (c) => (
          <RadarCard card={c} />
        ))}
      </section>

      <section aria-labelledby="r-shots" className="break-inside-avoid space-y-2">
        <h2 id="r-shots" className="text-xl">
          {T.shots}
        </h2>
        {body('shot_map', shots, (c) => (
          <ShotMapCard card={c} />
        ))}
      </section>

      <section aria-labelledby="r-similar" className="break-inside-avoid space-y-2">
        <h2 id="r-similar" className="text-xl">
          {T.similar}
        </h2>
        {report.similar.rows.length === 0 ? (
          <EmptyState>{report.similar.reason ?? T.similarNone}</EmptyState>
        ) : (
          <ol className="space-y-1 text-base">
            {report.similar.rows.map((r) => (
              <li
                key={`${r.player_id}-${r.comp_season}`}
                className="flex justify-between gap-2 border-b border-line py-1.5"
              >
                <span>
                  {displayName(r)}
                  <span className="text-chalk-2">
                    {' '}
                    · {[r.team_name, r.role_label].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="num text-chalk-2">{T.similarRow(r.score)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <footer
        data-testid="report-attribution"
        className="break-inside-avoid space-y-2 border-t-2 border-line pt-3 text-sm text-chalk-2"
      >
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
          {T.window(windowName, win.matches_ingested, win.matches_claimed)}.{' '}
          {T.builtAt(win.data_version, win.built_at.slice(0, 10))}.
        </p>
        <p>
          {T.generated(generated)}. {T.modelNote}
        </p>
      </footer>
    </article>
  );
}
