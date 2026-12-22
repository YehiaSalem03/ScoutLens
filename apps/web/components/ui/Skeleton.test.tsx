import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { strings } from '@/lib/strings';
import { PageSkeleton, type SkeletonShape } from './Skeleton';

const SHAPES: [SkeletonShape, string][] = [
  ['home', strings.ui.loadingPage.home],
  ['profile', strings.ui.loadingPage.player],
  ['similar', strings.ui.loadingPage.similar],
  ['report', strings.ui.loadingPage.report],
  ['league', strings.ui.loadingPage.league],
  ['team', strings.ui.loadingPage.team],
  ['matches', strings.ui.loadingPage.matches],
  ['replay', strings.ui.loadingPage.replay],
];

describe('PageSkeleton', () => {
  it.each(SHAPES)('the %s shape is one labelled busy status', (shape, label) => {
    render(<PageSkeleton shape={shape} label={label} />);
    const status = screen.getByRole('status', { name: label });
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('falls back to a generic page label', () => {
    render(<PageSkeleton />);
    expect(screen.getByRole('status', { name: strings.ui.pageLoading })).toBeInTheDocument();
  });

  it('shimmers instead of pulsing', () => {
    const { container } = render(<PageSkeleton shape="home" label="x" />);
    expect(container.querySelectorAll('.sl-shimmer').length).toBeGreaterThan(0);
    expect(container.querySelector('[class*="animate-pulse"]')).toBeNull();
  });

  it('runs the shimmer only when motion is allowed', () => {
    const css = readFileSync(resolve(process.cwd(), 'app/globals.css'), 'utf8');
    expect(css).toMatch(
      /@media screen and \(prefers-reduced-motion: no-preference\) \{\s*\.sl-shimmer::after \{[^}]*animation: sl-shimmer 1\.6s/,
    );
  });
});
