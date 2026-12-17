import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PercentileBar, PercentileLegend } from './PercentileBar';

describe('PercentileBar (shared)', () => {
  it('fills magnet-blue on a slate-2 track, neutral for a weakness, never green', () => {
    const { container, rerender } = render(<PercentileBar label="Goals" percentile={90} />);
    expect(container.querySelector('.bg-magnet-blue')).not.toBeNull();
    expect(container.querySelector('.bg-slate-2')).not.toBeNull();
    rerender(<PercentileBar label="Tackles" percentile={8} tone="weak" />);
    expect(container.querySelector('.bg-magnet-neutral')).not.toBeNull();
    expect(container.innerHTML).not.toMatch(/green|pct-|success|positive/);
  });

  it('keeps the whole label and stacks it above the bar below 480px', () => {
    render(<PercentileBar label="Expected assists (xA)" percentile={91} display="0.26 per 90" />);
    const label = screen.getByText('Expected assists (xA)');
    expect(label.parentElement?.className).toContain('w-full');
    expect(label.parentElement?.className).not.toContain('truncate');
    expect(screen.getByRole('meter', { name: 'Expected assists (xA)' })).toHaveAttribute(
      'aria-valuenow',
      '91',
    );
    expect(screen.getByText('91')).toBeInTheDocument();
  });

  it('says n/a instead of an empty bar when there is no percentile', () => {
    render(<PercentileBar label="Pressures" percentile={null} />);
    expect(screen.queryByRole('meter')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Pressures: n/a' })).toHaveTextContent('n/a');
  });

  it('draws the 80% range as a line with caps and says it in the meter text', () => {
    const { container } = render(
      <PercentileBar label="Goals" percentile={62} interval={{ lo: 45, hi: 80 }} />,
    );
    const whisker = container.querySelector('[data-interval]');
    expect(whisker).not.toBeNull();
    expect(whisker).toHaveAttribute('aria-hidden', 'true');
    expect(whisker?.children).toHaveLength(3);
    expect(screen.getByRole('meter', { name: 'Goals' })).toHaveAttribute(
      'aria-valuetext',
      '62nd percentile, 80% range 45th to 80th',
    );
  });

  it('draws no range when there is none, or the percentile is unknown', () => {
    const { container, rerender } = render(<PercentileBar label="Goals" percentile={62} />);
    expect(container.querySelector('[data-interval]')).toBeNull();
    rerender(<PercentileBar label="Goals" percentile={null} interval={{ lo: 1, hi: 2 }} />);
    expect(container.querySelector('[data-interval]')).toBeNull();
  });

  it('explains the bars in one sentence', () => {
    render(<PercentileLegend />);
    expect(screen.getByText(/percentile among/)).toBeInTheDocument();
  });
});
