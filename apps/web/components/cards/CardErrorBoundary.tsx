'use client';

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ErrorState } from '@/components/ui/ErrorState';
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
        <ErrorState
          title={strings.card.errorTitle}
          onRetry={() => this.setState({ error: null })}
          retryLabel={strings.card.retry}
        >
          {strings.card.errorBody}
        </ErrorState>
      );
    }
    return this.props.children;
  }
}
