'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { buttonClass } from './Button';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { strings } from '@/lib/strings';

function HomeLink() {
  return (
    <Link href="/" className={buttonClass('secondary', 'sm')}>
      {strings.ui.route.backHome}
    </Link>
  );
}

/** Body of a route's `error.tsx`: says what failed, keeps the shell, offers a retry and a way home. */
export function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('route failed', error);
  }, [error]);
  return (
    <div className="mx-auto max-w-3xl">
      <ErrorState
        title={strings.ui.route.errorTitle}
        onRetry={reset}
        retryLabel={strings.ui.retry}
        action={<HomeLink />}
      >
        {strings.ui.route.errorBody}
      </ErrorState>
    </div>
  );
}

/** Body of a route's `not-found.tsx`: names what was not found and links somewhere useful. */
export function RouteNotFound({
  title = strings.ui.route.notFoundTitle,
  href = '/',
  linkLabel = strings.ui.route.backHome,
}: {
  title?: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="mx-auto max-w-3xl">
      <EmptyState
        art="miss"
        className="overflow-hidden"
        title={title}
        action={
          <>
            <Link href={href} className={buttonClass('secondary', 'sm')}>
              {linkLabel}
            </Link>
            {href !== '/' && <HomeLink />}
          </>
        }
      >
        {strings.ui.route.notFoundBody}
      </EmptyState>
    </div>
  );
}
