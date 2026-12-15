import { MatchImage, renderPreview } from '@/lib/og/images';
import { loadMatchPreview } from '@/lib/og/preview-data';
import { OG_SIZE } from '@/lib/og/theme';

export const alt = 'ScoutLens match preview';
export const size = OG_SIZE;
export const contentType = 'image/png';

/** Link preview of a match: the score and the expected goals. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  return renderPreview(
    () => (Number.isInteger(id) && id > 0 ? loadMatchPreview(id) : Promise.resolve(null)),
    (m, logo) => <MatchImage m={m} logo={logo} />,
  );
}
