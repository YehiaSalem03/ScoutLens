import { cn } from './cn';

/**
 * The halfway line with a centre-circle notch: it separates the top-level sections of a screen the
 * way the halfway line separates the two halves of a pitch. Decorative, so hidden from assistive tech.
 */
export function HalfwayDivider({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('relative my-10 flex justify-center', className)}>
      <span className="absolute inset-x-0 top-1/2 h-px bg-line" />
      <span className="relative size-6 rounded-token border border-line bg-board" />
    </div>
  );
}
