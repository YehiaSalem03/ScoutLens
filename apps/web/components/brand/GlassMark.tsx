import { cn } from '@/components/ui/cn';

/**
 * The ScoutLens mark: a magnifying glass over the halfway line, with the red magnet (the subject)
 * and the blue one (the comparison) inside it. The handle is the marker yellow. One component so
 * the header logo and the opening splash draw the same shape.
 *
 * `animated` turns on the CSS hooks (`.sl-glass`, `.sl-red`, `.sl-blue`) that `.sl-mark` in
 * globals.css uses for the swing-in and the hover tilt; without it the mark is static. Every part
 * carries a `data-part` so the splash can draw it piece by piece. `size` is a pixel width, or any
 * CSS length; left out, the mark is 2.25rem wide like the header logo. `brand={false}` is for the
 * mark used as a small icon (the focused search field): it is not the logo, so it does not carry
 * `data-brand-mark`, which the splash and its test use to count logos on screen.
 */
export function GlassMark({
  size,
  animated = true,
  brand = true,
  className,
}: {
  size?: number | string;
  animated?: boolean;
  brand?: boolean;
  className?: string;
}) {
  const hook = (name: string) => (animated ? name : undefined);
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 32"
      className={cn(size === undefined && 'size-9', 'shrink-0 overflow-visible', className)}
      style={size === undefined ? undefined : { width: size, height: size }}
      data-brand-mark={brand ? '' : undefined}
    >
      <g className={hook('sl-glass')} data-part="glass">
        <circle cx="13" cy="13" r="10" fill="var(--slate)" data-part="lens" />
        <g fill="none" stroke="var(--chalk-2)" strokeWidth="1.2" opacity="0.55">
          <path d="M13 3V23" pathLength={1} data-part="halfway" />
          <circle cx="13" cy="13" r="4.2" pathLength={1} data-part="centre" />
        </g>
        <circle
          className={hook('sl-red')}
          cx="8.6"
          cy="14.2"
          r="3"
          fill="var(--magnet-red)"
          data-part="red"
        />
        <circle
          className={hook('sl-blue')}
          cx="17.6"
          cy="11.4"
          r="3"
          fill="var(--magnet-blue)"
          data-part="blue"
        />
        <circle
          cx="13"
          cy="13"
          r="10"
          fill="none"
          stroke="var(--chalk)"
          strokeWidth="2.6"
          pathLength={1}
          data-part="rim"
        />
        <path
          d="M20.6 20.6L28 28"
          stroke="#F2C94C"
          strokeWidth="4.2"
          strokeLinecap="round"
          data-part="handle"
        />
      </g>
    </svg>
  );
}
