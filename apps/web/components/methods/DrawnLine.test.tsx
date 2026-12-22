import { act, render } from '@testing-library/react';
import { domAnimation, LazyMotion } from 'motion/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CalibrationChart } from './CalibrationChart';
import { methods } from './methods-data';

const series = Object.entries(methods.xg.models).map(([name, m]) => ({
  name,
  bins: m.calibration,
}));

function chart() {
  return render(
    <LazyMotion features={domAnimation} strict>
      <CalibrationChart series={series} />
    </LazyMotion>,
  );
}

describe('DrawnLine', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('leaves the lines whole when the chart cannot be observed', () => {
    const { container } = chart();
    expect(container.querySelectorAll('polyline[data-draw]')).toHaveLength(series.length);
    expect(container.querySelector('mask')).toBeNull();
  });

  it('draws the lines once the chart is scrolled to, keeping their dashes', () => {
    const reports: ((isIntersecting: boolean) => void)[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
          reports.push((isIntersecting) => cb([{ isIntersecting }]));
        }
        observe() {}
        disconnect() {}
      },
    );
    const { container } = chart();
    act(() => reports.forEach((report) => report(false)));
    expect(container.querySelectorAll('mask')).toHaveLength(series.length);
    expect(container.querySelector('mask path')).toBeNull();
    act(() => reports.forEach((report) => report(true)));
    expect(container.querySelectorAll('mask path')).toHaveLength(series.length);
    const dashed = container.querySelectorAll('polyline[stroke-dasharray]');
    expect(dashed).toHaveLength(series.length - 1);
  });
});
