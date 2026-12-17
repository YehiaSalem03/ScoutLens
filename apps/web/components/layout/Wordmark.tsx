import Link from 'next/link';
import { GlassMark } from '@/components/brand/GlassMark';
import { strings } from '@/lib/strings';
import { cn } from '@/components/ui/cn';

/**
 * The glass mark (components/brand/GlassMark.tsx) and the name. On first load the glass swings in;
 * on hover or focus it tilts and the two magnets close in. Both are CSS only (`.sl-mark` in
 * globals.css) and the global reduced-motion guard turns them off. The text is live so it follows
 * the display font. The glass carries `data-brand-target`, the spot the opening splash lands on,
 * and the name is clipped until it lands (`.sl-word`).
 */
export function Wordmark({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn('sl-mark inline-flex items-center gap-2.5', className)}>
      <span data-brand-target="" className="inline-flex">
        <GlassMark />
      </span>
      <span className="sl-word type-display text-lg font-extrabold text-chalk">
        {strings.appName}
      </span>
    </Link>
  );
}
