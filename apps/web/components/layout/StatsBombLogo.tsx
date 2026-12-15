import { strings } from '@/lib/strings';
import { cn } from '@/components/ui/cn';

/**
 * The official StatsBomb logo (licence section 1.4: publications must carry it). It is the colour
 * lockup StatsBomb publishes for attribution, shown unchanged and only scaled (see
 * `public/statsbomb-logo.brief.md` for the source and terms). The mark is red and grey on a
 * transparent background, so it reads on both the dark board and the light whiteboard.
 */
export function StatsBombLogo({ className }: { className?: string }) {
  return (
    <img
      src="/statsbomb-logo.png"
      alt={strings.footer.logoAlt}
      width={120}
      height={19}
      className={cn('h-[19px] w-[120px] shrink-0', className)}
    />
  );
}
