import { CaseStudyImage, loadCaseStudyPreview } from '@/lib/og/case-study';
import { renderPreview } from '@/lib/og/images';
import { OG_SIZE } from '@/lib/og/theme';
import { caseStudyStrings } from '@/lib/strings-case-study';

export const alt = caseStudyStrings.band.previewAlt;
export const size = OG_SIZE;
export const contentType = 'image/png';
/** Drawn on request: a build has no API, and would keep the fallback picture for good. */
export const dynamic = 'force-dynamic';

/** Link preview of the case study: the finished board, the question and the short answer. */
export default async function Image() {
  return renderPreview(loadCaseStudyPreview, (p, logo) => <CaseStudyImage p={p} logo={logo} />);
}
