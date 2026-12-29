import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Radar } from './Radar';
import { RadarFocusProvider, useRadarFocus } from './radar-focus';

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

describe('Radar standing', () => {
  it('says where the figure stands, and rings a point at the centre', () => {
    const { container } = render(
      <Radar
        title="Season radar"
        axes={['Pass completion', 'Pressures', 'Dribbles']}
        series={[
          {
            name: 'Kirchhoff',
            values: [0.75, 70, null],
            readouts: ['68.4%', null, null],
            standings: ['lowest of 67 midfielders', 'better than 69% of 67 midfielders', null],
          },
        ]}
      />,
    );
    const marks = container.querySelectorAll('[data-mark]');
    expect(marks[0]).toHaveAttribute(
      'aria-label',
      'Kirchhoff, Pass completion: 68.4%, lowest of 67 midfielders',
    );
    expect(marks[1]).toHaveAttribute(
      'aria-label',
      'Kirchhoff, Pressures: better than 69% of 67 midfielders',
    );
    expect(marks[2]).toHaveAttribute('aria-label', 'Kirchhoff, Dribbles: not available');
    // The first and the unpublished point are both at the centre.
    expect(screen.getAllByTestId('radar-centre-ring')).toHaveLength(2);
  });
});

describe('Radar motion', () => {
  const series = [
    { name: 'Ozil', values: [97, 50, 40] },
    { name: 'Deulofeu', values: [60, 50, 40] },
  ];
  const axes3 = ['Expected assists (xA)', 'Pressures', 'Dribbles'];

  it('rests exactly on the data when nothing animates', () => {
    const { container } = render(<Radar title="Compare" axes={axes3} series={series} />);
    const poly = container.querySelectorAll('polygon');
    expect(poly).toHaveLength(2);
    // Vertex 0 of the 97th percentile sits 97% of the way from the centre to the top.
    const [x0, y0] = (poly[0]!.getAttribute('points') ?? '').split(' ')[0]!.split(',').map(Number);
    expect(x0).toBeCloseTo(230);
    expect(y0).toBeCloseTo(170 - 0.97 * 100);
    // No half-drawn outline: the series' own dash pattern is in force.
    expect(poly[0]!.getAttribute('stroke-dasharray')).toBeNull();
    expect(poly[1]!.getAttribute('stroke-dasharray')).toBe('5 3');
    expect(poly[0]!.getAttribute('pathLength')).toBeNull();
  });

  it('dims every overlay but the focused one', () => {
    const { container } = render(
      <RadarFocusProvider>
        <Focuser />
        <Radar title="Compare" axes={axes3} series={series} />
      </RadarFocusProvider>,
    );
    const opacities = () =>
      Array.from(container.querySelectorAll('svg > g[style]')).map(
        (g) => (g as SVGElement).style.opacity,
      );
    expect(opacities().every((o) => o === '1')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'focus second' }));
    // Two polygon layers then two dot layers: the first overlay fades in both.
    expect(opacities()).toEqual(['0.25', '1', '0.25', '1']);
    fireEvent.click(screen.getByRole('button', { name: 'clear' }));
    expect(opacities().every((o) => o === '1')).toBe(true);
  });
});

function Focuser() {
  const { setFocused } = useRadarFocus();
  return (
    <>
      <button onClick={() => setFocused(1)}>focus second</button>
      <button onClick={() => setFocused(null)}>clear</button>
    </>
  );
}
