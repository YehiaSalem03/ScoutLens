import { strings } from '@/lib/strings';

/**
 * StatsBomb logo (licence section 1.4: publications must carry it). An inline SVG in
 * `currentColor`, so it takes the surrounding text colour and stays visible on both the dark board
 * and the light whiteboard (a plain <img> cannot inherit colour). The wordmark below is a
 * placeholder until the official asset from https://statsbomb.com/media-pack/ is dropped in; swap
 * the <text> for its paths and keep `fill="currentColor"`.
 */
export function StatsBombLogo({ className }: { className?: string }) {
  return (
    <svg
      role="img"
      aria-label={strings.footer.logoAlt}
      xmlns="http://www.w3.org/2000/svg"
      width={112}
      height={22}
      viewBox="0 0 140 28"
      fill="currentColor"
      className={className}
    >
      <text x="0" y="21" fontFamily="Arial, Helvetica, sans-serif" fontSize="20" fontWeight="700">
        StatsBomb
      </text>
    </svg>
  );
}
