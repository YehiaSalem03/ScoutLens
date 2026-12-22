import { act, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAT_TOGGLE_EVENT, askAboutCard } from './chat-events';
import { ChatPanelLoader } from './ChatPanelLoader';

const failures = vi.hoisted(() => ({ left: 0 }));
const heard = vi.hoisted(() => ({ cards: 0 }));
const notifyError = vi.hoisted(() => vi.fn());
vi.mock('@/components/layout/toasts', () => ({ notifyError }));
let pathname = '/teams/1';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

/** A stand-in that listens the way the panel does, so what reaches it can be counted. */
vi.mock('./ChatPanel', async () => {
  const { useEffect, useState } = await import('react');
  const { ASK_CARD_EVENT, CHAT_TOGGLE_EVENT } = await import('./chat-events');
  function Panel() {
    const [open, setOpen] = useState(false);
    const [card, setCard] = useState('');
    // As the panel does when the page changes, which includes its first run.
    useEffect(() => setCard(''), []);
    useEffect(() => {
      const toggle = () => setOpen((v) => !v);
      const ask = (e: Event) => {
        heard.cards += 1;
        setCard((e as CustomEvent<{ title: string }>).detail.title);
        setOpen(true);
      };
      window.addEventListener(CHAT_TOGGLE_EVENT, toggle);
      window.addEventListener(ASK_CARD_EVENT, ask);
      return () => {
        window.removeEventListener(CHAT_TOGGLE_EVENT, toggle);
        window.removeEventListener(ASK_CARD_EVENT, ask);
      };
    }, []);
    return <p data-testid="panel">{`${open ? 'open' : 'closed'}:${card}`}</p>;
  }
  return {
    // Reading it fails on demand, which the loader sees as an import that did not arrive.
    get ChatPanel() {
      if (failures.left > 0) {
        failures.left -= 1;
        throw new Error('chunk');
      }
      return Panel;
    },
  };
});

const toggle = () => act(() => void window.dispatchEvent(new Event(CHAT_TOGGLE_EVENT)));
const ask = (title: string) => act(() => askAboutCard({ card_id: 'c', title }));
/** The panel, once it has also had the chance to take what the loader hands over. */
async function panel() {
  const found = await screen.findByTestId('panel');
  await act(() => new Promise<void>((done) => setTimeout(done, 20)));
  return found;
}

beforeEach(() => {
  failures.left = 0;
  heard.cards = 0;
  notifyError.mockClear();
  pathname = '/teams/1';
});

describe('ChatPanelLoader', () => {
  it('mounts nothing until the panel is asked for, then opens it', async () => {
    render(<ChatPanelLoader />);
    expect(screen.queryByTestId('panel')).not.toBeInTheDocument();
    toggle();
    expect(await panel()).toHaveTextContent('open:');
  });

  it('ends closed after two fast toggles', async () => {
    render(<ChatPanelLoader />);
    toggle();
    toggle();
    expect(await panel()).toHaveTextContent('closed:');
  });

  it('hands over the latest card exactly once', async () => {
    render(<ChatPanelLoader />);
    ask('First');
    ask('Second');
    expect(await panel()).toHaveTextContent('open:Second');
    expect(heard.cards).toBe(1);
  });

  it("keeps the card through development mode's second run of the panel's effects", async () => {
    render(
      <StrictMode>
        <ChatPanelLoader />
      </StrictMode>,
    );
    ask('Card');
    expect(await panel()).toHaveTextContent('open:Card');
  });

  it('keeps the card but closes when a toggle follows the ask', async () => {
    render(<ChatPanelLoader />);
    ask('Card');
    toggle();
    expect(await panel()).toHaveTextContent('closed:Card');
  });

  it('drops a waiting card when the page changes', async () => {
    const view = render(<ChatPanelLoader />);
    ask('Card');
    pathname = '/teams/2';
    view.rerender(<ChatPanelLoader />);
    expect(await panel()).toHaveTextContent(/^open:$/);
    expect(heard.cards).toBe(0);
  });

  it('says so when the panel does not arrive, and loads again next time', async () => {
    failures.left = 1;
    render(<ChatPanelLoader />);
    toggle();
    await waitFor(() => expect(notifyError).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('panel')).not.toBeInTheDocument();
    toggle();
    expect(await panel()).toHaveTextContent('open:');
  });
});
