import { TeamImage, renderPreview } from '@/lib/og/images';
import { loadTeamPreview } from '@/lib/og/preview-data';
import { OG_SIZE } from '@/lib/og/theme';

export const alt = 'ScoutLens team preview';
export const size = OG_SIZE;
export const contentType = 'image/png';

/** Link preview of a team: points won against the points its chances were worth. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  return renderPreview(
    () => (Number.isInteger(id) && id > 0 ? loadTeamPreview(id) : Promise.resolve(null)),
    (t, logo) => <TeamImage t={t} logo={logo} />,
  );
}
