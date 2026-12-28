/** The markings of a pitch drawn in portrait on a 68 x 100 grid. */
export function PitchLines() {
  const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 0.5 } as const;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 68 100"
      preserveAspectRatio="none"
      className="absolute inset-0 size-full text-line-strong"
    >
      <rect x="0.5" y="0.5" width="67" height="99" rx="1" {...line} />
      <path d="M0.5 50h67" {...line} />
      <circle cx="34" cy="50" r="9.15" {...line} />
      <rect x="13.8" y="0.5" width="40.4" height="16" {...line} />
      <rect x="24.8" y="0.5" width="18.4" height="5.5" {...line} />
      <rect x="13.8" y="83.5" width="40.4" height="16" {...line} />
      <rect x="24.8" y="94" width="18.4" height="5.5" {...line} />
    </svg>
  );
}
