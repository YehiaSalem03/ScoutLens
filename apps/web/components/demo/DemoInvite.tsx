'use client';

/**
 * Home's way into the demo. A fresh visit is asked whether to try it, once the live pitch has
 * played its season; `?ask=1` and the button ask at once, and `?demo=scout` starts a route without
 * asking. The question's own code and words arrive only when it is first needed.
 */
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { onSplashDone } from '@/components/brand/splash';
import { playSeason } from '@/components/home/hero/playback-store';
import { notifyInfo } from '@/components/layout/toasts';
import { onDemand, useOnDemand } from '@/components/search/CommandPaletteLoader';
import { Button } from '@/components/ui/Button';
import { strings } from '@/lib/strings';
import { getDemo, registerHomeStarter, takeFreshVisit } from './demo-store';
import { isRoute } from './routes';

const loadModule = onDemand(() => import('./DemoQuestion'));
const loadQuestion = () => loadModule().then((m) => m.DemoQuestion);

/** How fast the season plays ahead of the question. */
const PREVIEW_SPEED = 3;

/** `visit`: asked on arriving, so it says nothing when there is no demo to offer. */
type Asking = 'visit' | 'request' | null;

export function DemoInvite() {
  const params = useSearchParams();
  const asked = params?.get('ask') === '1';
  const route = params?.get('demo') ?? null;
  const [asking, setAsking] = useState<Asking>(null);
  /** A visit's question is still to come. */
  const due = useRef(false);
  const request = useCallback(() => {
    due.current = false;
    setAsking('request');
  }, []);
  const close = useCallback(() => setAsking(null), []);
  const onOpenChange = useCallback((open: boolean) => !open && close(), [close]);
  const Question = useOnDemand(asking !== null, onOpenChange, loadQuestion);

  useEffect(() => registerHomeStarter(request), [request]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = onSplashDone(() => {
      // A tick later: on a first load the router has not yet taken over `replaceState`, and
      // writing before it does would break Back to this entry.
      timer = setTimeout(() => {
        const visit = takeFreshVisit();
        if (asked || route !== null) {
          const url = new URL(window.location.href);
          url.searchParams.delete('ask');
          url.searchParams.delete('demo');
          window.history.replaceState(null, '', url);
        }
        if (isRoute(route)) {
          void loadModule()
            .then((m) => m.startRoute(route))
            .catch(() => notifyInfo(strings.demo.cannotStart));
        } else if (asked) request();
        // Automated browsers are not asked, as they see no splash either.
        else if (visit && !navigator.webdriver && !getDemo()) {
          playSeason(PREVIEW_SPEED);
          due.current = true;
          void loadModule()
            .then((m) => m.afterSeason(() => due.current && setAsking('visit')))
            .catch(() => {});
        }
      }, 0);
    });
    return () => {
      off();
      clearTimeout(timer);
      // Gone from Home, or asked another way: the visit's question is off.
      due.current = false;
    };
  }, [asked, route, request]);

  return (
    <>
      <Button onClick={request} className="min-h-11 sm:min-h-0">
        {strings.demo.start}
      </Button>
      {Question && asking && <Question quiet={asking === 'visit'} onClose={close} />}
    </>
  );
}
