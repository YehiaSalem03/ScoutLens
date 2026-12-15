import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Radar } from './Radar';

const axes = ['npxG per 90', 'Expected assists', 'Pressures', 'Dribbles'];

describe('Radar', () => {
  it('names the axes round the chart and numbers them for narrow screens', () => {
    const { container } = render(
      <Radar
        title="Season radar"
        axes={axes}
        series={[{ name: 'Mahrez', values: [90, 70, 20, null] }]}
      />,
    );
    const texts = Array.from(container.querySelectorAll('svg text'));
    const named = texts.filter((t) => t.getAttribute('class')?.includes('max-[479px]:hidden'));
    const numbered = texts.filter((t) => t.getAttribute('class')?.includes('min-[480px]:hidden'));
    // Names show from 480px up; below it only the numbers do, so no label is squeezed to unreadable.
    expect(named).toHaveLength(axes.length);
    expect(numbered.map((t) => t.textContent)).toEqual(['1', '2', '3', '4']);
  });

  it('lists every axis with its percentile below 480px, in chart order', () => {
    render(
      <Radar
        title="Season radar"
        axes={axes}
        series={[{ name: 'Mahrez', values: [90, 70, 20, null] }]}
      />,
    );
    const legend = screen.getByTestId('radar-legend');
    expect(legend.className).toContain('min-[480px]:hidden');
    const items = within(legend).getAllByRole('listitem', { hidden: true });
    expect(items.map((li) => li.textContent)).toEqual([
      '1npxG per 9090',
      '2Expected assists70',
      '3Pressures20',
      '4Dribblesn/a',
    ]);
  });

  it('keeps the data table as the text alternative', () => {
    render(
      <Radar
        title="Season radar"
        axes={axes}
        series={[{ name: 'Mahrez', values: [90, 70, 20, 5] }]}
      />,
    );
    expect(screen.getByRole('row', { name: /Pressures 20/ })).toBeInTheDocument();
  });

  it('lets every series be hovered, with the value and the percentile', () => {
    const { container } = render(
      <Radar
        title="Compare"
        axes={['Expected assists (xA)', 'Pressures', 'Dribbles']}
        series={[
          { name: 'Ozil', values: [97, 50, 40], readouts: ['0.35 per 90', null, null] },
          { name: 'Deulofeu', values: [60, 50, 40], readouts: ['0.12 per 90', null, null] },
          { name: 'Third', values: [10, 50, 40], readouts: ['0.01 per 90', null, null] },
        ]}
      />,
    );
    // Polygons never take the pointer, so a later series cannot cover an earlier one's dots.
    for (const poly of container.querySelectorAll('polygon')) {
      expect(poly.getAttribute('pointer-events')).toBe('none');
    }
    const marks = container.querySelectorAll('[data-mark]');
    const hover = (index: number) => {
      fireEvent.mouseEnter(marks[index] as Element);
      return screen.getByRole('tooltip');
    };
    expect(hover(0)).toHaveTextContent(
      'Ozil, Expected assists (xA): 0.35 per 90 · 97th percentile',
    );
    expect(hover(3)).toHaveTextContent(
      'Deulofeu, Expected assists (xA): 0.12 per 90 · 60th percentile',
    );
    expect(hover(6)).toHaveTextContent(
      'Third, Expected assists (xA): 0.01 per 90 · 10th percentile',
    );
  });
});
