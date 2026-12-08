import { render, screen, within } from '@testing-library/react';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { describe, expect, it } from 'vitest';
import type { Meta } from '@/lib/api';
import { AppShell } from './AppShell';

const meta = {
  data_version: 'abc123',
  competitions: [
    { comp_season: '2/27', competition: 'Premier League', season: '2015/2016' },
    { comp_season: '11/27', competition: 'La Liga', season: '2015/2016' },
  ],
  attribution: {
    text: 'StatsBomb Open Data',
    url: 'https://github.com/statsbomb/open-data',
    logo_required: true,
  },
} as unknown as Meta;

function renderShell(m: Meta | null) {
  return render(
    <NuqsTestingAdapter>
      <AppShell meta={m}>
        <p>page body</p>
      </AppShell>
    </NuqsTestingAdapter>,
  );
}

describe('AppShell', () => {
  it('has a competition switcher, the StatsBomb logo and the attribution link', () => {
    renderShell(meta);
    const switcher = screen.getByRole('combobox', { name: 'Competition and season' });
    expect(within(switcher).getAllByRole('option')).toHaveLength(3);
    expect(screen.getByRole('img', { name: 'StatsBomb' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'StatsBomb Open Data' })).toHaveAttribute(
      'href',
      'https://github.com/statsbomb/open-data',
    );
    expect(screen.getByText('page body')).toBeInTheDocument();
  });

  it('degrades to a banner when /meta is unavailable', () => {
    renderShell(null);
    expect(screen.getByRole('alert')).toHaveTextContent('data service is not responding');
    expect(screen.getByRole('img', { name: 'StatsBomb' })).toBeInTheDocument();
  });
});

describe('AppShell polish', () => {
  it('says "Data provided by StatsBomb" once and shows a single competition as a label', () => {
    const one = { ...meta, competitions: [meta.competitions[0]!] } as unknown as Meta;
    const text = renderShell({ ...one, attribution: { ...one.attribution, text: 'Data provided by StatsBomb' } } as Meta).container.textContent ?? '';
    expect(text.match(/provided by/gi)).toHaveLength(1);
    expect(screen.queryByRole('combobox', { name: 'Competition and season' })).not.toBeInTheDocument();
    expect(screen.getByText('Premier League 2015/2016')).toBeInTheDocument();
  });
});
