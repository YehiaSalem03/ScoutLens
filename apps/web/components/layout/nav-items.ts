import {
  ArrowLeftRight,
  Bookmark,
  FlaskConical,
  Play,
  Shield,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { strings } from '@/lib/strings';

export interface NavItem {
  href: string;
  label: string;
  Icon: LucideIcon;
  /** Extra path prefixes that keep this item active (e.g. a profile page belongs to Players). */
  also?: readonly string[];
}

export const NAV: readonly NavItem[] = [
  { href: '/', label: strings.nav.home, Icon: Users, also: ['/players'] },
  { href: '/teams', label: strings.nav.teams, Icon: Shield },
  { href: '/compare', label: strings.nav.compare, Icon: ArrowLeftRight },
  { href: '/shortlist', label: strings.nav.shortlist, Icon: Bookmark },
  { href: '/squad-lab', label: strings.nav.squadLab, Icon: FlaskConical },
  { href: '/matches', label: strings.nav.matches, Icon: Play },
];

/** Whether `pathname` belongs to a nav item: exact for Home, prefix for the rest. */
export function isActive(item: NavItem, pathname: string | null): boolean {
  if (!pathname) return false;
  if (item.href === '/')
    return pathname === '/' || (item.also ?? []).some((p) => pathname.startsWith(p));
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
