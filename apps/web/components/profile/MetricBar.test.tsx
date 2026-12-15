import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MetricBar } from './MetricBar';

describe('MetricBar', () => {
  it('fills magnet-blue for a strength and neutral for a weakness, never green', () => {
    const { container, rerender } = render(<MetricBar label="Goals" percentile={90} />);
    expect(container.querySelector('.bg-magnet-blue')).not.toBeNull();
    rerender(<MetricBar label="Tackles" percentile={8} tone="weak" />);
    expect(container.querySelector('.bg-magnet-neutral')).not.toBeNull();
    expect(container.innerHTML).not.toMatch(/green|pct-|success/);
  });

  it('keeps the whole label and puts it on its own line below 480px', () => {
    render(<MetricBar label="Expected assists (xA)" percentile={91} display="0.26 per 90" />);
    const label = screen.getByText('Expected assists (xA)');
    expect(label.parentElement?.className).toContain('w-full');
    expect(label.parentElement?.className).not.toContain('truncate');
    expect(screen.getByRole('meter', { name: 'Expected assists (xA)' })).toHaveAttribute(
      'aria-valuenow',
      '91',
    );
  });

  it('says n/a instead of drawing an empty bar when there is no percentile', () => {
    render(<MetricBar label="Pressures" percentile={null} />);
    expect(screen.getByRole('img', { name: /Pressures/ })).toHaveTextContent('n/a');
  });
});
