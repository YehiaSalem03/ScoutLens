'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/components/ui/cn';
import { strings } from '@/lib/strings';
import { NAV, isActive } from './nav-items';

/**
 * The primary navigation list. `top` is the desktop bar: text links with a chalk underline under
 * the current one. `sheet` is the phone menu: large rows with an icon. The current item carries
 * `aria-current="page"` in both.
 */
export function NavLinks({
  variant = 'top',
  onNavigate,
}: {
  variant?: 'top' | 'sheet';
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const top = variant === 'top';
  return (
    <nav aria-label={strings.shell.primaryNav}>
      <ul className={top ? 'flex items-stretch gap-1' : 'grid gap-1'}>
        {NAV.map((item) => {
          const active = isActive(item, pathname);
          return (
            <li
              key={item.href}
              className={cn('flex', top && item.wideOnly && 'max-[1439px]:hidden')}
            >
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                onClick={onNavigate}
                className={cn(
                  'relative flex items-center font-medium min-[1440px]:whitespace-nowrap transition-colors duration-(--dur-1)',
                  top
                    ? 'h-14 px-3 text-base text-chalk-2 hover:text-chalk aria-[current=page]:text-chalk after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:origin-left after:scale-x-0 after:bg-chalk after:transition-transform after:duration-(--dur-2) aria-[current=page]:after:scale-x-100'
                    : 'w-full gap-3 rounded-ctl px-3 py-3 text-lg text-chalk hover:bg-slate-2 aria-[current=page]:bg-slate-2',
                )}
              >
                {!top && <item.Icon aria-hidden="true" className="size-5 shrink-0 text-chalk-2" />}
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
