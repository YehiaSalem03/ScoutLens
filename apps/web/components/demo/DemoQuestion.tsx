'use client';

/**
 * The opening question: which job to try. Only routes the server can build are offered, so it
 * appears once that is known, and not at all when there are none.
 */
import { ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { notifyInfo } from '@/components/layout/toasts';
import { MagnetDrop } from '@/components/motion/MagnetDrop';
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

/** Each job's magnet. */
const MAGNET: Record<DemoRoute, string> = {
  scout: 'bg-magnet-red text-magnet-ink',
  analyst: 'bg-magnet-blue text-magnet-ink',
  fan: 'bg-magnet-yellow text-magnet-yellow-ink',
};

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
      className="demo-question max-h-[calc(100dvh-14vh)] overflow-y-auto"
    >
      <div className="space-y-4 p-5 sm:p-6">
        <div className="space-y-2">
          <DialogTitle className="type-display text-2xl leading-tight sm:text-3xl">
            {Q.title}
          </DialogTitle>
          <DialogDescription className="text-base text-chalk-2">{Q.intro}</DialogDescription>
        </div>
        <ul className="space-y-3">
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
                  className="group flex w-full items-center gap-4 rounded-board border-2 border-line-strong bg-slate-2 px-4 py-3 text-left sm:py-4 transition-colors duration-(--dur-1) hover:border-(--handle)"
                >
                  <MagnetDrop delay={0.15 + i * 0.12} className="shrink-0">
                    <span
                      aria-hidden="true"
                      className={`type-display flex size-12 items-center justify-center rounded-full text-xl shadow-magnet ${MAGNET[script.route]}`}
                    >
                      {route.name[0]}
                    </span>
                  </MagnetDrop>
                  <span className="min-w-0 flex-1">
                    <span className="type-display block text-xl">{route.name}</span>
                    <span className="block text-base text-chalk">
                      {route.line(script.stops[0]!.facts)}
                    </span>
                  </span>
                  <ArrowRight
                    aria-hidden="true"
                    className="size-5 shrink-0 text-chalk-2 transition-transform duration-(--dur-1) group-hover:translate-x-1"
                  />
                </button>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          onClick={onClose}
          className="mx-auto block min-h-11 rounded-ctl px-3 text-sm text-chalk-2 underline underline-offset-4 hover:text-chalk"
        >
          {Q.dismiss}
        </button>
      </div>
    </Dialog>
  );
}
