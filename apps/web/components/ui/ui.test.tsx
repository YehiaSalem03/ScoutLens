import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { wrapAxisLabel } from '@/lib/charts/radar-geometry';
import { Card } from './Card';
import { DataTable, type Column } from './DataTable';
import { ErrorState } from './ErrorState';
import { PercentileBar } from './PercentileBar';
import { TermHint } from './TermHint';
import { ThemeProvider, THEME_STORAGE_KEY } from './ThemeProvider';
import { ThemeToggle } from './ThemeToggle';

function stubMatchMedia(dark: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: dark && q.includes('dark'),
    media: q,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe('ThemeToggle', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
  });

  it('defaults to dark and persists an explicit choice, system included', async () => {
    stubMatchMedia(false);
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect(document.documentElement).toHaveClass('dark');

    await userEvent.click(screen.getByRole('radio', { name: 'Light' }));
    expect(document.documentElement).not.toHaveClass('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');

    await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement).toHaveClass('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    await userEvent.click(screen.getByRole('radio', { name: 'System' }));
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
    expect(document.documentElement).not.toHaveClass('dark');
  });

  it('restores the stored choice on load', () => {
    stubMatchMedia(false);
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect(document.documentElement).toHaveClass('dark');
  });
});

describe('Card', () => {
  it('puts secondary controls in a header menu that opens, acts and closes', async () => {
    const onSelect = vi.fn();
    render(
      <Card
        id="c"
        title="Bridge"
        menu={[
          { key: 'a', label: 'Ask why', onSelect },
          { key: 's', label: 'Computed', description: 'No model.' },
        ]}
      >
        body
      </Card>,
    );
    expect(screen.queryByRole('menu')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Options for Bridge' }));
    expect(within(screen.getByRole('menu')).getByText('No model.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ask why' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('closes the menu on Escape and returns focus to its button', async () => {
    render(
      <Card title="Bridge" menu={[{ key: 'a', label: 'Ask why', onSelect: () => undefined }]}>
        body
      </Card>,
    );
    const button = screen.getByRole('button', { name: 'Options for Bridge' });
    await userEvent.click(button);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(button).toHaveFocus();
  });
});

describe('DataTable', () => {
  type Row = { name: string; n: number | null };
  const rows: Row[] = [
    { name: 'a', n: 2 },
    { name: 'b', n: null },
    { name: 'c', n: 9 },
  ];
  const columns: Column<Row>[] = [
    { key: 'name', header: 'Name', cell: (r) => r.name },
    { key: 'n', header: 'Count', align: 'right', sortValue: (r) => r.n, cell: (r) => r.n ?? '-' },
  ];

  it('sorts descending first, then ascending, with missing values last, and reports aria-sort', async () => {
    render(<DataTable columns={columns} rows={rows} rowKey={(r) => r.name} caption="t" />);
    const order = () =>
      screen
        .getAllByRole('row')
        .slice(1)
        .map((r) => r.textContent?.[0]);
    await userEvent.click(screen.getByRole('button', { name: 'Sort by Count' }));
    expect(order()).toEqual(['c', 'a', 'b']);
    expect(screen.getByRole('columnheader', { name: /Count/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Sort by Count' }));
    expect(order()).toEqual(['a', 'c', 'b']);
  });

  it('makes the first cell a real link when rows have an href', () => {
    render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.name}
        caption="t"
        rowHref={(r) => `/x/${r.name}`}
      />,
    );
    expect(screen.getByRole('link', { name: 'a' })).toHaveAttribute('href', '/x/a');
  });
});

describe('PercentileBar', () => {
  it('always prints the number and says n/a for an unranked value', () => {
    const { rerender } = render(<PercentileBar label="npxG" percentile={82.4} />);
    expect(screen.getByRole('meter', { name: 'npxG' })).toHaveAttribute('aria-valuenow', '82.4');
    expect(screen.getByText('82')).toBeInTheDocument();
    rerender(<PercentileBar label="npxG" percentile={null} />);
    expect(screen.queryByRole('meter')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'npxG: n/a' })).toHaveTextContent('n/a');
  });
});

describe('TermHint and ErrorState', () => {
  it('explains a known term on focus and falls back to plain text for an unknown one', async () => {
    render(
      <>
        <TermHint term="ppda">PPDA</TermHint> <TermHint term="nope">plain</TermHint>
      </>,
    );
    await userEvent.tab();
    expect(await screen.findAllByText(/Lower means more pressing/)).not.toHaveLength(0);
    expect(screen.getByText('plain')).not.toHaveAttribute('tabindex');
  });

  it('announces a failure and offers a retry', async () => {
    const retry = vi.fn();
    render(<ErrorState onRetry={retry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('This did not load. Try again.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
  });
});

describe('wrapAxisLabel', () => {
  it('wraps long radar labels instead of truncating them', () => {
    expect(wrapAxisLabel('Expected assists per 90')).toEqual(['Expected', 'assists per 90']);
    expect(wrapAxisLabel('Goals')).toEqual(['Goals']);
    expect(
      wrapAxisLabel('A really quite extraordinarily long metric label here').join(' '),
    ).toContain('here');
  });
});

describe('CardMenu keyboard', () => {
  const items = [
    { key: 'a', label: 'First', onSelect: () => undefined },
    { key: 'b', label: 'Second', onSelect: () => undefined },
    { key: 'c', label: 'Third', onSelect: () => undefined },
  ];

  it('moves focus to the first action on open and cycles with the arrow keys', async () => {
    render(
      <Card title="Bridge" menu={items}>
        body
      </Card>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Options for Bridge' }));
    expect(screen.getByRole('menuitem', { name: 'First' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Second' })).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: 'Third' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'First' })).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'Third' })).toHaveFocus();
  });

  it('returns focus to the button after an action is chosen', async () => {
    render(
      <Card title="Bridge" menu={items}>
        body
      </Card>,
    );
    const button = screen.getByRole('button', { name: 'Options for Bridge' });
    await userEvent.click(button);
    await userEvent.keyboard('{Enter}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(button).toHaveFocus();
  });
});
