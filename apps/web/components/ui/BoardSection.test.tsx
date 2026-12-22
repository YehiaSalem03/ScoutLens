import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BoardSection } from './BoardSection';

describe('BoardSection', () => {
  it('reveals only when asked', () => {
    const { container, rerender } = render(<BoardSection title="Plain">x</BoardSection>);
    expect(container.querySelector('[data-reveal]')).toBeNull();
    rerender(
      <BoardSection title="Revealed" reveal>
        x
      </BoardSection>,
    );
    expect(screen.getByRole('region', { name: 'Revealed' }).parentElement).toHaveAttribute(
      'data-reveal',
    );
  });
});
