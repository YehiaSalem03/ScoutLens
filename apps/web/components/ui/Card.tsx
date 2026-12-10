import type { ReactNode } from 'react';
import { cn } from './cn';
import { CardMenu, type CardMenuItem } from './CardMenu';
import { TermHint } from './TermHint';
import { strings } from '@/lib/strings';

/**
 * The one card: title (with an optional glossary hint), subtitle, a header action area plus the
 * "..." menu, the body, and a footer for caveats and source. Everything that frames content
 * (profile, team, compare, charts) goes through this, so spacing and weight stay uniform.
 */
export function Card({
  id,
  title,
  term,
  subtitle,
  actions,
  menu,
  footer,
  className,
  bodyClassName,
  children,
}: {
  /** Used to wire `aria-labelledby`; defaults to a title-less region. */
  id?: string;
  title: string;
  /** Glossary key: the title gets a dotted underline and a plain-English tooltip. */
  term?: string;
  subtitle?: string;
  actions?: ReactNode;
  menu?: readonly CardMenuItem[];
  footer?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  const titleId = id ? `${id}-title` : undefined;
  return (
    <section
      aria-labelledby={titleId}
      className={cn('rounded-lg border border-line bg-surface p-4', className)}
    >
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-semibold text-ink">
            {term ? <TermHint term={term}>{title}</TermHint> : title}
          </h2>
          {subtitle && <p className="text-sm text-ink-muted">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {actions}
          {menu && menu.length > 0 && (
            <CardMenu items={menu} label={strings.ui.cardMenu.label(title)} />
          )}
        </div>
      </header>
      <div className={cn('mt-3', bodyClassName)}>{children}</div>
      {footer && <footer className="mt-3 text-xs text-ink-muted">{footer}</footer>}
    </section>
  );
}
