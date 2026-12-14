import {
  ArrowLeftRight,
  Bookmark,
  CalendarDays,
  FlaskConical,
  Shield,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { strings } from '@/lib/strings';

export interface NavItem {
  href: string;
  label: string;
  Icon: LucideIcon;
  /** The two-key shortcut that goes here (`g` then the letter). */
  keys: string;
  /** Extra path prefixes that keep this item active (e.g. a profile page belongs to Players). */
  also?: readonly string[];
}

export const NAV: readonly NavItem[] = [
  { href: '/', label: strings.nav.home, Icon: Users, keys: 'g p', also: ['/players'] },
  { href: '/teams', label: strings.nav.teams, Icon: Shield, keys: 'g t' },
  { href: '/matches', label: strings.nav.matches, Icon: CalendarDays, keys: 'g m' },
  { href: '/compare', label: strings.nav.compare, Icon: ArrowLeftRight, keys: 'g c' },
  { href: '/shortlist', label: strings.nav.shortlist, Icon: Bookmark, keys: 'g s' },
  { href: '/squad-lab', label: strings.nav.squadLab, Icon: FlaskConical, keys: 'g l' },
];

/** Whether `pathname` belongs to a nav item: exact for Home, prefix for the rest. */
export function isActive(item: NavItem, pathname: string | null): boolean {
  if (!pathname) return false;
  if (item.href === '/')
    return pathname === '/' || (item.also ?? []).some((p) => pathname.startsWith(p));
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
