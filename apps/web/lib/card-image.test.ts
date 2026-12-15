import { beforeEach, describe, expect, it, vi } from 'vitest';
import { strings } from './strings';

const toasts = vi.hoisted(() => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }));
vi.mock('@/components/layout/toasts', () => toasts);
const html = vi.hoisted(() => ({ toBlob: vi.fn() }));
vi.mock('html-to-image', () => html);

import {
  cardImageFilename,
  downloadCardImage,
  IMAGE_IGNORE_ATTR,
  renderCardImage,
} from './card-image';

describe('cardImageFilename', () => {
  it('is scoutlens-<card>-<entity>.png', () => {
    expect(cardImageFilename('radar', 'player-3814')).toBe('scoutlens-radar-player-3814.png');
  });

  it('turns a card id or entity into a safe name', () => {
    expect(cardImageFilename('Form trend', 'Team 22 / Spurs')).toBe(
      'scoutlens-form-trend-team-22-spurs.png',
    );
  });

  it('leaves the entity out when the page has none', () => {
    expect(cardImageFilename('key_metrics_table', null)).toBe('scoutlens-key-metrics-table.png');
  });
});

// jsdom does not implement image decoding.
HTMLImageElement.prototype.decode = () => Promise.resolve();

function cardNode(): HTMLElement {
  const section = document.createElement('section');
  section.innerHTML = '<h2>Radar</h2><div data-image-ignore="">menu</div>';
  document.body.append(section);
  return section;
}

describe('renderCardImage', () => {
  beforeEach(() => {
    html.toBlob.mockReset();
    document.body.innerHTML = '';
  });

  it('draws the card with a footer that carries the logo, the attribution and the page address', async () => {
    let drawn: HTMLElement | undefined;
    html.toBlob.mockImplementation((node: HTMLElement) => {
      drawn = node;
      return Promise.resolve(new Blob(['png'], { type: 'image/png' }));
    });
    const blob = await renderCardImage(cardNode(), 'https://example.test/players/7');
    expect(blob.type).toBe('image/png');
    expect(drawn?.textContent).toContain(strings.footer.attribution);
    expect(drawn?.textContent).toContain('https://example.test/players/7');
    expect(drawn?.querySelector('img')?.getAttribute('src')).toBe('/statsbomb-logo.png');
    expect(drawn?.querySelector('img')?.getAttribute('alt')).toBe(strings.footer.logoAlt);
  });

  it('leaves menu buttons out of the picture and removes its working frame afterwards', async () => {
    let filter: ((n: Node) => boolean) | undefined;
    html.toBlob.mockImplementation((_n: HTMLElement, opts: { filter: (n: Node) => boolean }) => {
      filter = opts.filter;
      return Promise.resolve(new Blob(['png']));
    });
    const before = document.body.children.length;
    await renderCardImage(cardNode(), 'u');
    const ignored = document.createElement('div');
    ignored.setAttribute(IMAGE_IGNORE_ATTR, '');
    expect(filter?.(ignored)).toBe(false);
    expect(filter?.(document.createElement('div'))).toBe(true);
    expect(document.body.children.length).toBe(before + 1); // only the card itself remains
  });
});

describe('downloadCardImage', () => {
  beforeEach(() => {
    html.toBlob.mockReset();
    toasts.notifyError.mockReset();
    document.body.innerHTML = '';
  });

  it('saves a file with the right name', async () => {
    html.toBlob.mockResolvedValue(new Blob(['png']));
    vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() });
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    await expect(
      downloadCardImage(cardNode(), { cardId: 'radar', entity: 'player-7' }),
    ).resolves.toBe(true);
    expect(names).toEqual(['scoutlens-radar-player-7.png']);
    expect(toasts.notifyError).not.toHaveBeenCalled();
  });

  it('shows an error toast when the picture cannot be drawn', async () => {
    html.toBlob.mockRejectedValue(new Error('tainted canvas'));
    await expect(downloadCardImage(cardNode(), { cardId: 'radar', entity: null })).resolves.toBe(
      false,
    );
    expect(toasts.notifyError).toHaveBeenCalledWith(strings.cardImage.failed);
  });
});
