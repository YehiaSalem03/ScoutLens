import type { Metadata } from 'next';
import type { MatchPreview, PlayerPreview, TeamPreview } from './preview-data';

/**
 * The page metadata for a shared link. The image comes from the segment's opengraph-image file,
 * so it is not named here; the Twitter card is the large-image kind.
 */
export function previewMetadata(
  p: Pick<PlayerPreview | TeamPreview | MatchPreview, 'title' | 'description'>,
): Metadata {
  return {
    title: p.title,
    description: p.description,
    openGraph: { title: p.title, description: p.description, type: 'website' },
    twitter: { card: 'summary_large_image', title: p.title, description: p.description },
  };
}
