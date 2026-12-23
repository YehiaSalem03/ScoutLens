import { render, screen, within } from '@testing-library/react';
import { domMax, LazyMotion } from 'motion/react';
import { describe, expect, it, vi } from 'vitest';
import { CASE_STUDY_PATH } from '@/lib/repo-url';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { NAV } from './nav-items';
import { NavLinks } from './NavLinks';

const path = vi.hoisted(() => ({ current: '/teams' }));
vi.mock('next/navigation', () => ({ usePathname: () => path.current }));

function renderNav(variant: 'top' | 'sheet' = 'top') {
  return render(
    <LazyMotion features={domMax} strict>
      <NavLinks variant={variant} />
    </LazyMotion>,
  );
}

describe('NavLinks', () => {
  it('draws one yellow bar, inside the current link only', () => {
    path.current = '/teams';
    renderNav();
    const bars = screen.getAllByTestId('nav-bar');
    expect(bars).toHaveLength(1);
    expect(within(screen.getByRole('link', { name: 'Teams' })).getByTestId('nav-bar')).toBe(
      bars[0],
    );
    expect(bars[0]).toHaveAttribute('aria-hidden', 'true');
  });

  it('keeps Players current on a profile page', () => {
    path.current = '/players/10960';
    renderNav();
    expect(screen.getByRole('link', { name: 'Players' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getAllByTestId('nav-bar')).toHaveLength(1);
  });

  it('links the case study, whose search words are the page question', () => {
    path.current = CASE_STUDY_PATH;
    renderNav();
    expect(screen.getByRole('link', { name: caseStudyStrings.navLabel })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const item = NAV.find((n) => n.href === CASE_STUDY_PATH)!;
    expect(item.keywords).toContain(caseStudyStrings.title.toLowerCase());
    expect(new Set(NAV.map((n) => n.keys)).size).toBe(NAV.length);
  });

  it('marks the current item in the phone sheet without the bar', () => {
    path.current = '/matches';
    renderNav('sheet');
    expect(screen.getByRole('link', { name: 'Matches' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByTestId('nav-bar')).toBeNull();
  });
});
