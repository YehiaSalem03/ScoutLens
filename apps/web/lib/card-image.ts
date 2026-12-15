import { strings } from './strings';

/** Lower-case words joined by dashes, so a title or id is safe in a file name. */
function slug(text: string): string {
  return (
    text
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'card'
  );
}

/** `scoutlens-<card>-<entity>.png`; the entity is the page the card belongs to, such as `player-3814`. */
export function cardImageFilename(cardId: string, entity: string | null): string {
  return (
    ['scoutlens', slug(cardId), entity ? slug(entity) : null].filter(Boolean).join('-') + '.png'
  );
}

/** Marks a part of a card that stays out of the picture (its menu button). */
export const IMAGE_IGNORE_ATTR = 'data-image-ignore';

const PIXEL_RATIO = 2;
const PAD = 20;

function footerStrip(url: string): HTMLElement {
  const strip = document.createElement('div');
  strip.style.cssText =
    'display:flex;align-items:center;gap:12px;margin-top:16px;padding-top:12px;font-size:12px;border-top:1px solid var(--line-strong, currentColor);';
  const logo = document.createElement('img');
  logo.src = '/statsbomb-logo.png';
  logo.alt = strings.footer.logoAlt;
  logo.style.cssText = 'height:19px;width:120px;flex:none;';
  const text = document.createElement('div');
  text.style.cssText = 'min-width:0;line-height:1.35;';
  const attribution = document.createElement('div');
  attribution.textContent = `${strings.footer.attribution}. ${strings.cardImage.modelNote}`;
  const link = document.createElement('div');
  link.textContent = url;
  link.style.cssText = 'opacity:.75;overflow-wrap:anywhere;';
  text.append(attribution, link);
  strip.append(logo, text);
  return strip;
}

/**
 * Renders a card to a PNG in the theme on screen. The card is copied into an off-screen frame with
 * the board background and a footer strip (StatsBomb logo, attribution and the page address), so
 * every image carries the attribution the data licence asks for. Nothing is uploaded: the file is
 * built in the browser and saved from there.
 */
export async function renderCardImage(card: HTMLElement, url: string): Promise<Blob> {
  const { toBlob } = await import('html-to-image');
  const frame = document.createElement('div');
  const board = getComputedStyle(document.body).backgroundColor;
  frame.style.cssText = `position:fixed;left:-10000px;top:0;box-sizing:border-box;width:${
    card.offsetWidth + PAD * 2
  }px;padding:${PAD}px;background:${board};color:${getComputedStyle(document.body).color};`;
  frame.append(card.cloneNode(true), footerStrip(url));
  document.body.append(frame);
  try {
    await Promise.all(
      Array.from(frame.querySelectorAll('img')).map((img) => img.decode().catch(() => undefined)),
    );
    const blob = await toBlob(frame, {
      pixelRatio: PIXEL_RATIO,
      backgroundColor: board,
      // The frame sits off-screen while it is measured; the copy that is drawn must not.
      style: { position: 'static', left: '0', top: '0' },
      filter: (node) => !(node instanceof HTMLElement && node.hasAttribute(IMAGE_IGNORE_ATTR)),
    });
    if (!blob) throw new Error('The card could not be drawn');
    return blob;
  } finally {
    frame.remove();
  }
}

function save(blob: Blob, filename: string): void {
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/** Saves `card` as `scoutlens-<card>-<entity>.png`. Returns false after showing an error toast. */
export async function downloadCardImage(
  card: HTMLElement,
  opts: { cardId: string; entity: string | null; url?: string },
): Promise<boolean> {
  const { notifyError } = await import('@/components/layout/toasts');
  try {
    const blob = await renderCardImage(card, opts.url ?? window.location.href);
    save(blob, cardImageFilename(opts.cardId, opts.entity));
    return true;
  } catch {
    notifyError(strings.cardImage.failed);
    return false;
  }
}
