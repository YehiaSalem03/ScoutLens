import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { strings } from '@/lib/strings';

export interface Crumb {
  label: string;
  /** Omit on the current page: it renders as text with `aria-current="page"`. */
  href?: string;
}

/** Where you are, as links back up the tree (Players › Harry Kane › Similar). Replaces "Back to…" links. */
export function Breadcrumbs({ items }: { items: readonly Crumb[] }) {
  return (
    <nav aria-label={strings.shell.breadcrumb} className="print:hidden">
      <ol className="flex flex-wrap items-center gap-1 text-sm text-chalk-2">
        {items.map((c, i) => (
          <li key={`${i}-${c.label}`} className="inline-flex items-center gap-1">
            {i > 0 && <ChevronRight aria-hidden="true" className="size-3.5" />}
            {c.href ? (
              <Link href={c.href} className="text-chalk underline hover:no-underline">
                {c.label}
              </Link>
            ) : (
              <span aria-current="page" className="text-chalk">
                {c.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
