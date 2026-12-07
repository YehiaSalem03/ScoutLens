'use client';

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { strings } from '@/lib/strings';

interface Props {
  children: ReactNode;
  /** Names the card in the console so a failed card can be traced. */
  cardId?: string;
}
interface State {
  error: Error | null;
}

/**
 * One card throwing must not take the page down (PLAN section 8: every card is isolated). The
 * server-side twin is `failed_charts` in the dashboard payload; this catches render-time failures
 * of an otherwise valid payload (a renderer bug, an unexpected row shape).
 */
export class CardErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`card ${this.props.cardId ?? '(unknown)'} failed`, error, info.componentStack);
  }

  override render() {
    if (this.state.error) {
      return (
        <div role="alert" className="rounded-lg border border-negative/50 bg-surface p-4">
          <p className="font-medium text-negative">{strings.card.errorTitle}</p>
          <p className="mt-1 text-sm text-ink-muted">{strings.card.errorBody}</p>
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="mt-3 rounded-md border border-line px-3 py-1 text-sm hover:bg-surface-raised"
          >
            {strings.card.retry}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
