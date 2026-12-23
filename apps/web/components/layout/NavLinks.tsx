'use client';

import { m } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/components/ui/cn';
import { dur, ease, spring, STAGGER } from '@/lib/motion';
import { strings } from '@/lib/strings';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { NAV, isActive } from './nav-items';

/**
 * The primary navigation list. `top` is the desktop bar: text links with a short marker-yellow bar
 * under the current one, which slides to the next link when the route changes (one shared
 * `layoutId`, so Motion carries it across). `sheet` is the phone menu: large rows with an icon that
 * stagger in as the sheet opens. The current item carries `aria-current="page"` in both.
 */
export function NavLinks({
  variant = 'top',
  onNavigate,
}: {
  variant?: 'top' | 'sheet';
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const reduced = useReducedMotion();
  const top = variant === 'top';
  return (
    <nav aria-label={strings.shell.primaryNav}>
      <ul className={top ? 'flex items-stretch gap-1' : 'grid gap-1'}>
        {NAV.map((item, i) => {
          const active = isActive(item, pathname);
          const link = (
            <Link
              href={item.href}
              aria-current={active ? 'page' : undefined}
              onClick={onNavigate}
              className={cn(
                'relative flex items-center font-medium whitespace-nowrap transition-colors duration-(--dur-1)',
                top
                  ? 'h-14 px-2.5 text-base text-chalk-2 hover:text-chalk aria-[current=page]:text-chalk'
                  : 'w-full gap-3 rounded-ctl px-3 py-3 text-lg text-chalk hover:bg-slate-2 aria-[current=page]:bg-slate-2',
              )}
            >
              {!top && <item.Icon aria-hidden="true" className="size-5 shrink-0 text-chalk-2" />}
              {item.label}
              {top && active && (
                <m.span
                  aria-hidden="true"
                  layoutId="nav-bar"
                  transition={spring.soft}
                  data-testid="nav-bar"
                  className="sl-nav-bar absolute inset-x-2.5 bottom-0 h-0.5 rounded-token"
                />
              )}
            </Link>
          );
          if (top) {
            return (
              <li key={item.href} className={cn('flex', item.wideOnly && '@max-[84.99rem]:hidden')}>
                {link}
              </li>
            );
          }
          return (
            <m.li
              key={item.href}
              className="flex"
              data-reveal=""
              initial={reduced ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={
                reduced
                  ? { duration: 0 }
                  : { duration: dur.base, ease: ease.out, delay: 0.08 + i * STAGGER }
              }
            >
              {link}
            </m.li>
          );
        })}
      </ul>
    </nav>
  );
}
