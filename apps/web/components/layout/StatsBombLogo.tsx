import { strings } from '@/lib/strings';

/**
 * StatsBomb logo (licence section 1.4: publications must carry it). The file at
 * `public/statsbomb-logo.svg` is a placeholder wordmark until the official asset is dropped in;
 * a plain <img> keeps that swap a file replacement with no code change.
 */
export function StatsBombLogo({ className }: { className?: string }) {
  return (
    <img
      src="/statsbomb-logo.svg"
      alt={strings.footer.logoAlt}
      width={112}
      height={22}
      className={className}
    />
  );
}
