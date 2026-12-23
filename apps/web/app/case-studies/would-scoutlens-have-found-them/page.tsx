import type { Metadata } from 'next';
import Link from 'next/link';
import { CaseStudyView } from '@/components/case-study/CaseStudyView';
import { buttonClass } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { fetchCaseStudy, type CaseStudyResult } from '@/lib/api';
import { previewMetadata } from '@/lib/og/metadata';
import { strings } from '@/lib/strings';
import { caseStudyStrings } from '@/lib/strings-case-study';

const S = caseStudyStrings;

export const metadata: Metadata = previewMetadata({
  title: strings.og.title(S.title),
  description: S.description,
});

/**
 * "Would ScoutLens have found them?" (server). No `loading.tsx` beside it, so the heading is in the
 * first paint. No results and no API are different things and say so differently.
 */
export default async function CaseStudyRoute() {
  const result = await fetchCaseStudy().catch((): CaseStudyResult | null => null);
  if (result?.study) return <CaseStudyView study={result.study} />;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-3xl leading-tight md:text-5xl">{S.title}</h1>
      {result ? (
        <EmptyState
          title={S.empty}
          action={
            <>
              <Link href="/how-it-works" className={buttonClass('secondary', 'md', 'min-h-11')}>
                {S.emptyHow}
              </Link>
              <Link href="/" className={buttonClass('secondary', 'md', 'min-h-11')}>
                {strings.ui.route.backHome}
              </Link>
            </>
          }
        >
          {S.emptyBody}
        </EmptyState>
      ) : (
        <ErrorState title={S.errorTitle} refresh>
          {S.errorBody}
        </ErrorState>
      )}
    </div>
  );
}
