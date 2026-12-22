import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DemoOff } from './DemoOff';

describe('DemoOff', () => {
  it('says the demo is offline and links to the code', () => {
    render(<DemoOff />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('This demo is offline');
    expect(screen.getByRole('link', { name: 'Read the code on GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/YehiaSalem03/ScoutLens',
    );
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  });
});
