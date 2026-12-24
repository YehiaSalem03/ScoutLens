import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataTable } from '@/components/ui/DataTable';

/** jsdom lays nothing out, so the sizes a browser would measure are given. */
function sizes(box: number, content: number) {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(box);
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(content);
}

const table = (
  <DataTable
    caption="Results"
    columns={[{ key: 'name', header: 'Name', cell: (r: { name: string }) => r.name }]}
    rows={[{ name: 'One' }]}
    rowKey={(r) => r.name}
  />
);

describe('a table in a scrolling box', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is a named tab stop while its content is wider than the box', () => {
    sizes(300, 500);
    render(table);
    const region = screen.getByRole('group', { name: 'Results' });
    expect(region).toHaveAttribute('tabindex', '0');
    expect(region).toContainElement(screen.getByRole('table'));
  });

  it('is left alone while everything fits', () => {
    sizes(500, 500);
    render(table);
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(screen.getByRole('table').parentElement).not.toHaveAttribute('tabindex');
  });
});
