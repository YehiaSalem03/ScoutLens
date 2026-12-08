import { notFound } from 'next/navigation';
import { fetchPlayerReport, type ReportPayload } from '@/lib/api';
import { strings } from '@/lib/strings';
import { ReportView } from './ReportView';

/**
 * Report route (server): one fetch, rendered to HTML. An unknown player or season is a real 404;
 * a dead API shows an alert instead of throwing, as on the profile.
 */
export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const playerId = Number(id);
  if (!Number.isInteger(playerId) || playerId <= 0) notFound();
  const comp = typeof query.comp === 'string' && query.comp ? query.comp : undefined;

  let report: ReportPayload | null;
  try {
    report = await fetchPlayerReport(playerId, comp);
  } catch {
    return (
      <div role="alert" className="mx-auto max-w-3xl rounded-lg border border-negative/50 p-4">
        <p className="font-medium text-negative">{strings.report.loadError}</p>
      </div>
    );
  }
  if (!report) notFound();
  return <ReportView report={report} />;
}
