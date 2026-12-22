import type { ReportPayload } from '@/lib/api';

/** "2015/2016" reads as "2015/16" in the title and on the sheet. */
export function compName(report: ReportPayload): string {
  const { competition_name, season_name, comp_season } = report.data_window;
  const season = season_name?.replace(/^(\d{4})\/\d{2}(\d{2})$/, '$1/$2');
  return [competition_name, season].filter(Boolean).join(' ') || comp_season;
}
