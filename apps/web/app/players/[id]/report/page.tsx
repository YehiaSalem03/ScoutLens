import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ErrorState } from '@/components/ui/ErrorState';
import { fetchPlayerReport, type ReportPayload } from '@/lib/api';
import { displayName } from '@/lib/format';
import { previewMetadata } from '@/lib/og/metadata';
import { strings } from '@/lib/strings';
import { compName } from './format';
import { ReportView } from './ReportView';

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One fetch per request, shared by the metadata and the page. */
const loadReport = cache(fetchPlayerReport);

async function request({ params, searchParams }: Props) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const playerId = Number(id);
  return {
    playerId: Number.isInteger(playerId) && playerId > 0 ? playerId : null,
    comp: typeof query.comp === 'string' && query.comp ? query.comp : undefined,
  };
}

/** The title browsers offer as the PDF's file name, and the description of a shared link. */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { playerId, comp } = await request(props);
  if (playerId === null) return {};
  const report = await loadReport(playerId, comp).catch(() => null);
  if (!report) return {};
  return previewMetadata({
    title: strings.report.metaTitle(displayName(report.header), compName(report)),
    description: report.summary.points[0]?.text ?? strings.tagline,
  });
}

/**
 * Report route (server): one fetch, rendered to HTML. An unknown player or season is a real 404;
 * a dead API shows an alert instead of throwing, as on the profile.
 */
export default async function ReportPage(props: Props) {
  const { playerId, comp } = await request(props);
  if (playerId === null) notFound();

  let report: ReportPayload | null;
  try {
    report = await loadReport(playerId, comp);
  } catch {
    return (
      <ErrorState refresh title={strings.report.loadError} className="mx-auto max-w-3xl">
        {null}
      </ErrorState>
    );
  }
  if (!report) notFound();
  return <ReportView report={report} />;
}
