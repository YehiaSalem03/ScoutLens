/**
 * The phone layout has no floating chat button (it would sit on the content), so the top bar's
 * chat button asks the drawer to toggle through this window event instead of sharing state.
 */
export const CHAT_TOGGLE_EVENT = 'scoutlens:toggle-chat';

/** Where a card's figures come from, in the shape the chat API takes as `focus.scope`. */
export interface AskScope {
  view:
    | 'home'
    | 'player'
    | 'team'
    | 'compare'
    | 'similar'
    | 'shortlist'
    | 'squad_lab'
    | 'replay'
    | 'match'
    | 'report';
  id?: number;
  ids?: number[];
  comp?: string;
  window?: 'last_5' | 'last_10' | 'season';
}

/** The card the user asked Scout Desk about. `scope` absent = the page the panel is open on. */
export interface AskCardDetail {
  card_id: string;
  title: string;
  scope?: AskScope;
}

/**
 * "Ask Scout Desk about this": a card menu, a replay panel or a tile group fires this and the chat
 * panel opens with that card in focus. A window event for the same reason as `CHAT_TOGGLE_EVENT`:
 * the panel lives in the shell, far from the card.
 */
export const ASK_CARD_EVENT = 'scoutlens:ask-card';

export function askAboutCard(detail: AskCardDetail): void {
  window.dispatchEvent(new CustomEvent<AskCardDetail>(ASK_CARD_EVENT, { detail }));
}
