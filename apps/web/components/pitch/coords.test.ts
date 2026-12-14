import { describe, expect, it } from 'vitest';
import { binRect, toSvg, viewBoxFor } from './coords';

describe('toSvg', () => {
  it('keeps StatsBomb axes in the horizontal orientation', () => {
    expect(toSvg(0, 0)).toEqual({ x: 0, y: 0 });
    expect(toSvg(120, 80)).toEqual({ x: 120, y: 80 });
    expect(toSvg(102, 40)).toEqual({ x: 102, y: 40 });
  });

  it('turns the pitch a quarter turn so the attack points up', () => {
    // Own goal line, left touchline -> bottom-left; opposition goal line, left touchline -> top-left.
    expect(toSvg(0, 0, 'vertical')).toEqual({ x: 0, y: 120 });
    expect(toSvg(120, 0, 'vertical')).toEqual({ x: 0, y: 0 });
    expect(toSvg(120, 80, 'vertical')).toEqual({ x: 80, y: 0 });
    expect(toSvg(60, 40, 'vertical')).toEqual({ x: 40, y: 60 });
  });

  it('clamps points that fall outside the lines', () => {
    expect(toSvg(-3, 85)).toEqual({ x: 0, y: 80 });
    expect(toSvg(124, -1, 'vertical')).toEqual({ x: 0, y: 0 });
  });
});

describe('viewBoxFor third', () => {
  it('crops to the attacking third, vertical keeps the width', () => {
    expect(viewBoxFor('vertical', 'third')).toEqual({ minX: 0, minY: 0, width: 80, height: 40 });
    expect(viewBoxFor('horizontal', 'third')).toEqual({ minX: 80, minY: 0, width: 40, height: 80 });
  });
});

describe('viewBoxFor', () => {
  it('swaps width and height when vertical and halves the length when cropped', () => {
    expect(viewBoxFor('horizontal', 'full')).toEqual({ minX: 0, minY: 0, width: 120, height: 80 });
    expect(viewBoxFor('vertical', 'full')).toEqual({ minX: 0, minY: 0, width: 80, height: 120 });
    expect(viewBoxFor('horizontal', 'attacking')).toEqual({
      minX: 60,
      minY: 0,
      width: 60,
      height: 80,
    });
    expect(viewBoxFor('vertical', 'attacking')).toEqual({
      minX: 0,
      minY: 0,
      width: 80,
      height: 60,
    });
  });

  it('keeps every cropped point inside the cropped box', () => {
    const box = viewBoxFor('vertical', 'attacking');
    const p = toSvg(60, 40, 'vertical');
    expect(p.y).toBeLessThanOrEqual(box.minY + box.height);
  });
});

describe('binRect', () => {
  const grid = { cols: 24, rows: 16 };
  it('maps the first and last bin to opposite corners', () => {
    expect(binRect(0, 0, grid)).toEqual({ x: 0, y: 0, width: 5, height: 5 });
    expect(binRect(23, 15, grid)).toEqual({ x: 115, y: 75, width: 5, height: 5 });
  });

  it('rotates with the pitch', () => {
    // Last column (nearest the opposition goal) is the top row when vertical.
    expect(binRect(23, 0, grid, 'vertical')).toEqual({ x: 0, y: 0, width: 5, height: 5 });
  });
});
