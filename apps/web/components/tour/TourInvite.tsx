'use client';

/**
 * Home's way into the tour: the button, and the `?tour=1` link. Nothing else starts it. It stays
 * mounted when there are no stops, so the link can still say why nothing happened.
 */
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';
import { onSplashDone } from '@/components/brand/splash';
import { notifyInfo } from '@/components/layout/toasts';
import { Button } from '@/components/ui/Button';
import { strings } from '@/lib/strings';
import type { TourStop } from './stops';
import { registerHomeStarter, startTour } from './tour-store';

export function TourInvite({ stops }: { stops: readonly TourStop[] }) {
  const asked = useSearchParams()?.get('tour') === '1';
  const latest = useRef(stops);
  latest.current = stops;
  const start = useCallback(() => {
    if (latest.current.length > 0) startTour(latest.current);
    else notifyInfo(strings.tour.cannotStart);
  }, []);

  useEffect(() => registerHomeStarter(start), [start]);

  useEffect(() => {
    if (!asked) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = onSplashDone(() => {
      // A tick later: on a first load the router has not yet taken over `replaceState`, and
      // writing before it does would break Back to this entry.
      timer = setTimeout(() => {
        const url = new URL(window.location.href);
        if (url.searchParams.get('tour') !== '1') return;
        url.searchParams.delete('tour');
        window.history.replaceState(null, '', url);
        start();
      }, 0);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [asked, start]);

  if (stops.length === 0) return null;
  return (
    <Button onClick={start} className="min-h-11 sm:min-h-0">
      {strings.tour.start}
    </Button>
  );
}
