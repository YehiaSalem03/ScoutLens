'use client';

import { MessageSquare } from 'lucide-react';
import { CardMenu, type CardMenuItem } from '@/components/ui/CardMenu';
import { strings } from '@/lib/strings';
import { askAboutCard, type AskScope } from './chat-events';

/** The "Ask Scout Desk about this" row for a card's own menu. */
export function askAboutItem(cardId: string, title: string, scope?: AskScope): CardMenuItem {
  return {
    key: 'ask-about',
    label: strings.chat.askAbout.menu,
    icon: <MessageSquare aria-hidden="true" className="size-4" />,
    onSelect: () => askAboutCard({ card_id: cardId, title, ...(scope ? { scope } : {}) }),
  };
}

/**
 * A small "..." menu with just the Ask Scout Desk action, for panels that are not data cards
 * (the replay panels, a group of KPI tiles). `title` is the panel's visible heading.
 */
export function AskAbout({
  cardId,
  title,
  scope,
}: {
  cardId: string;
  title: string;
  scope?: AskScope;
}) {
  return (
    <CardMenu
      label={strings.ui.cardMenu.label(title)}
      items={[askAboutItem(cardId, title, scope)]}
    />
  );
}
