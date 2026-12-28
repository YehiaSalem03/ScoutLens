'use client';

/**
 * The opening question: which job to try. Only routes the server can build are offered, so it
 * appears once that is known, and not at all when there are none.
 */
import { useEffect, useRef, useState } from 'react';
import { notifyInfo } from '@/components/layout/toasts';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogDescription, DialogTitle } from '@/components/ui/Dialog';
import { strings } from '@/lib/strings';
import { demoStrings as S } from '@/lib/strings-demo';
import { isScript, startDemo } from './demo-store';
import { DEMO_ROUTES, type DemoRoute, type DemoScript } from './types';

/** Null when the route cannot be built, or the server did not say. */
export async function fetchScript(route: DemoRoute): Promise<DemoScript | null> {
  try {
    const response = await fetch(`/demo/script?route=${route}`, { cache: 'no-store' });
    if (!response.ok) return null;
    const script: unknown = await response.json();
    return isScript(script) ? script : null;
  } catch {
    return null;
  }
}

function begin(script: DemoScript): void {
  // Fetched now, so the card is there as soon as the question has gone.
  void import('./DemoCard');
  startDemo(script);
}

/** Starts one route without asking; says so when it cannot. */
export async function startRoute(route: DemoRoute): Promise<void> {
  const script = await fetchScript(route);
  if (script) begin(script);
  else notifyInfo(strings.demo.cannotStart);
}

export function DemoQuestion({ quiet, onClose }: { quiet: boolean; onClose: () => void }) {
  const [scripts, setScripts] = useState<readonly DemoScript[] | null>(null);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let wanted = true;
    void Promise.all(DEMO_ROUTES.map(fetchScript)).then((all) => {
      if (!wanted) return;
      const built = all.filter((s): s is DemoScript => s !== null);
      if (built.length > 0) return setScripts(built);
      if (!quiet) notifyInfo(strings.demo.cannotStart);
      onClose();
    });
    return () => {
      wanted = false;
    };
    // Asked once per opening.
  }, []);

  if (!scripts) return null;
  const Q = S.question;
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={Q.title}
      ownTitle
      ownDescription
      initialFocus={first}
      className="max-h-[calc(100dvh-14vh)] overflow-y-auto"
    >
      <div className="space-y-4 p-5">
        <div className="space-y-2">
          <DialogTitle className="type-display text-2xl leading-tight">{Q.title}</DialogTitle>
          <DialogDescription className="text-base text-chalk-2">{Q.intro}</DialogDescription>
        </div>
        <ul className="space-y-2">
          {scripts.map((script, i) => {
            const route = S.routes[script.route];
            return (
              <li key={script.route}>
                <button
                  ref={i === 0 ? first : undefined}
                  type="button"
                  onClick={() => {
                    onClose();
                    begin(script);
                  }}
                  className="block w-full rounded-ctl border-2 border-line-strong px-4 py-3 text-left transition-colors duration-(--dur-1) hover:border-(--handle) hover:bg-slate-2"
                >
                  <span className="type-display block text-lg">{route.name}</span>
                  <span className="block text-base text-chalk-2">
                    {route.line(script.stops[0]!.facts)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <Button onClick={onClose} className="min-h-11 w-full justify-center">
          {Q.dismiss}
        </Button>
      </div>
    </Dialog>
  );
}
