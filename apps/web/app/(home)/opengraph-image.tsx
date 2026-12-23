import { HomeImage, loadHomePreview } from '@/lib/og/home';
import { renderPreview } from '@/lib/og/images';
import { OG_SIZE } from '@/lib/og/theme';
import { strings } from '@/lib/strings';

export const alt = strings.og.home.imageAlt;
export const size = OG_SIZE;
export const contentType = 'image/png';
/** Drawn on request: a build has no API, and would keep the fallback picture for good. */
export const dynamic = 'force-dynamic';

/** Link preview of Home: the league headline beside the top scorer's shots on the night pitch. */
export default async function Image() {
  return renderPreview(loadHomePreview, (p, logo) => <HomeImage p={p} logo={logo} />);
}
