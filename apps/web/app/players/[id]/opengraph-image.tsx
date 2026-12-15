import { PlayerImage, renderPreview } from '@/lib/og/images';
import { loadPlayerPreview } from '@/lib/og/preview-data';
import { OG_SIZE } from '@/lib/og/theme';

export const alt = 'ScoutLens player preview';
export const size = OG_SIZE;
export const contentType = 'image/png';

/** Link preview of a player: the percentile radar, the name and the headline finding. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  return renderPreview(
    () => (Number.isInteger(id) && id > 0 ? loadPlayerPreview(id) : Promise.resolve(null)),
    (p, logo) => <PlayerImage p={p} logo={logo} />,
  );
}
