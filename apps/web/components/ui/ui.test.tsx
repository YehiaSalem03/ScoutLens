import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { wrapAxisLabel } from '@/lib/charts/radar-geometry';
import { Card } from './Card';
import { DataTable, type Column } from './DataTable';
import { ErrorState } from './ErrorState';
import { PercentileBar } from './PercentileBar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './Tabs';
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

describe('Tabs', () => {
  function Demo({ onValueChange }: { onValueChange?: (v: string) => void }) {
    return (
      <Tabs defaultValue="a" {...(onValueChange ? { onValueChange } : {})}>
        <TabsList aria-label="Demo">
          <TabsTrigger value="a">Alpha</TabsTrigger>
          <TabsTrigger value="b">Beta</TabsTrigger>
          <TabsTrigger value="c">Gamma</TabsTrigger>
        </TabsList>
        <TabsContent value="a">First</TabsContent>
        <TabsContent value="b">Second</TabsContent>
        <TabsContent value="c">Third</TabsContent>
      </Tabs>
    );
  }

  it('puts one sliding bar in the active tab and moves it with the selection', async () => {
    render(<Demo />);
    const bars = () => screen.getAllByTestId('tab-bar');
    expect(bars()).toHaveLength(1);
    expect(within(screen.getByRole('tab', { name: 'Alpha' })).getByTestId('tab-bar')).toBeTruthy();
    await userEvent.click(screen.getByRole('tab', { name: 'Gamma' }));
    expect(bars()).toHaveLength(1);
    expect(within(screen.getByRole('tab', { name: 'Gamma' })).getByTestId('tab-bar')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Gamma' })).toHaveAttribute('aria-selected', 'true');
  });

  it('shows exactly one panel, the new one slides in from the side of travel, and the first is just there', async () => {
    const onValueChange = vi.fn();
    render(<Demo onValueChange={onValueChange} />);
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    // Nothing animates on first paint.
    expect(screen.getByRole('tabpanel')).not.toHaveStyle({ opacity: '0' });
    await userEvent.click(screen.getByRole('tab', { name: 'Beta' }));
    expect(onValueChange).toHaveBeenCalledWith('b');
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Second');
    expect(screen.getByRole('tabpanel').style.transform).toContain('12px');
    await userEvent.click(screen.getByRole('tab', { name: 'Alpha' }));
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(screen.getByRole('tabpanel').style.transform).toContain('-12px');
  });

  it('keeps arrow-key movement, and gives each set of tabs its own bar', async () => {
    render(
      <>
        <Demo />
        <Tabs value="x">
          <TabsList aria-label="Other">
            <TabsTrigger value="x">Ex</TabsTrigger>
          </TabsList>
          <TabsContent value="x">Why</TabsContent>
        </Tabs>
      </>,
    );
    expect(screen.getAllByTestId('tab-bar')).toHaveLength(2);
    screen.getByRole('tab', { name: 'Alpha' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Beta' })).toHaveFocus();
  });
});
