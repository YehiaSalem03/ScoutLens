import { describe, expect, it } from 'vitest';
import { ordinal } from './index';

describe('ordinal', () => {
  it('picks st, nd, rd and th, with 11 to 13 as th', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 91, 100, 111].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '23rd',
      '91st',
      '100th',
      '111th',
    ]);
  });
});
