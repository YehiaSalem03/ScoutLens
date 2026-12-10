'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { strings } from '@/lib/strings';
import { cn } from '@/components/ui/cn';
import { NAV, isActive } from './nav-items';

/**
 * The primary navigation list, shared by the desktop sidebar and the mobile drawer. The active
 * item carries `aria-current="page"` and a filled style; in `rail` mode (narrow desktops) the
 * label is visually hidden but stays the link's accessible name.
 */
export function NavLinks({
  rail = false,
  onNavigate,
}: {
  rail?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return (
    <nav aria-label={strings.shell.primaryNav}>
      <ul className="space-y-1">
        {NAV.map((item) => {
          const active = isActive(item, pathname);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                title={item.label}
                aria-current={active ? 'page' : undefined}
                onClick={onNavigate}
                className={cn(
                  'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                  rail && 'justify-center lg:justify-start',
                  active ? 'bg-brand-500/12 text-brand-500' : 'text-ink hover:bg-surface-raised',
                )}
              >
                <item.Icon aria-hidden="true" className="size-5 shrink-0" />
                <span className={rail ? 'sr-only lg:not-sr-only' : undefined}>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
