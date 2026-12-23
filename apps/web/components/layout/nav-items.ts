import {
  ArrowLeftRight,
  Bookmark,
  CalendarDays,
  BookOpenCheck,
  FlaskConical,
  History,
  Shield,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { CASE_STUDY_PATH } from '@/lib/repo-url';
import { strings } from '@/lib/strings';

export interface NavItem {
  href: string;
  label: string;
  Icon: LucideIcon;
  /** The two-key shortcut that goes here (`g` then the letter). */
  keys: string;
  /** Extra path prefixes that keep this item active (e.g. a profile page belongs to Players). */
  also?: readonly string[];
  /** Extra words the command palette matches besides the label. */
  keywords?: readonly string[];
  /** Shown in the desktop bar only from 1440px up, where it fits; always in the phone menu and the palette. */
  wideOnly?: boolean;
}

export const NAV: readonly NavItem[] = [
  {
    href: '/',
    label: strings.nav.home,
    Icon: Users,
    keys: 'g p',
    also: ['/players'],
    keywords: ['home'],
  },
  { href: '/teams', label: strings.nav.teams, Icon: Shield, keys: 'g t' },
  { href: '/matches', label: strings.nav.matches, Icon: CalendarDays, keys: 'g m' },
  { href: '/compare', label: strings.nav.compare, Icon: ArrowLeftRight, keys: 'g c' },
  { href: '/shortlist', label: strings.nav.shortlist, Icon: Bookmark, keys: 'g s' },
  { href: '/squad-lab', label: strings.nav.squadLab, Icon: FlaskConical, keys: 'g l' },
  {
    href: CASE_STUDY_PATH,
    label: strings.nav.caseStudy,
    Icon: History,
    keys: 'g f',
    // The page's own question; written out so its copy does not ship on every route.
    keywords: ['would scoutlens have found them?', 'case study'],
    wideOnly: true,
  },
  {
    href: '/how-it-works',
    label: strings.nav.howItWorks,
    Icon: BookOpenCheck,
    keys: 'g h',
    keywords: ['methods', 'xg', 'reliability', 'models'],
    wideOnly: true,
  },
];

/** Whether `pathname` belongs to a nav item: exact for Home, prefix for the rest. */
export function isActive(item: NavItem, pathname: string | null): boolean {
  if (!pathname) return false;
  if (item.href === '/')
    return pathname === '/' || (item.also ?? []).some((p) => pathname.startsWith(p));
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
