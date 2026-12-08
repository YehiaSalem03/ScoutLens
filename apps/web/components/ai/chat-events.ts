/**
 * The phone layout has no floating chat button (it would sit on the content), so the top bar's
 * chat button asks the drawer to toggle through this window event instead of sharing state.
 */
export const CHAT_TOGGLE_EVENT = 'scoutlens:toggle-chat';
