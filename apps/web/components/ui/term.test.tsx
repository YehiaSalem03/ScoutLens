import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Term, TermLabel } from './Term';

describe('Term', () => {
  it('puts an (i) beside the label, named for the term', () => {
    render(<Term id="field_tilt">Field tilt</Term>);
    expect(screen.getByText('Field tilt')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'What is field tilt?' })).toBeInTheDocument();
  });

  it('shows the label alone for an id with no entry', () => {
    render(<Term id="not_a_term">Whatever</Term>);
    expect(screen.getByText('Whatever')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('finds the entry from the label itself', () => {
    render(
      <>
        <TermLabel label="xG" />
        <TermLabel label="Assists" />
      </>,
    );
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});
