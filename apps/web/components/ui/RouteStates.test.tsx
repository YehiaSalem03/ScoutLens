import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { RouteError, RouteNotFound } from './RouteStates';

const R = strings.ui.route;

describe('RouteError', () => {
  it('keeps the retry and offers a way home', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<RouteError error={new Error('x')} reset={() => {}} />);
    expect(screen.getByRole('button', { name: strings.ui.retry })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: R.backHome })).toHaveAttribute('href', '/');
    vi.restoreAllMocks();
  });
});

describe('RouteNotFound', () => {
  it('links home once by default', () => {
    render(<RouteNotFound />);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name: R.backHome })).toHaveAttribute('href', '/');
  });

  it('adds a home link beside a more specific one', () => {
    render(<RouteNotFound href="/teams" linkLabel={R.backTeams} />);
    expect(screen.getByRole('link', { name: R.backTeams })).toHaveAttribute('href', '/teams');
    expect(screen.getByRole('link', { name: R.backHome })).toHaveAttribute('href', '/');
  });

  it('has one decorative magnet that rolls off the board', () => {
    const { container } = render(<RouteNotFound />);
    const miss = container.querySelectorAll('.sl-miss');
    expect(miss).toHaveLength(1);
    expect(miss[0]?.closest('[aria-hidden="true"]')).not.toBeNull();
  });
});
