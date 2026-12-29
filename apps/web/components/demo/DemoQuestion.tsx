'use client';

/**
 * The opening card: what the site is, why this season, and which job to try. Only routes the server
 * can build are offered, so it appears once that is known, and not at all when there are none.
 */
import { ArrowRight, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { playSeason, onSeasonLanded } from '@/components/home/hero/playback-store';
import { notifyInfo } from '@/components/layout/toasts';
import { MagnetDrop } from '@/components/motion/MagnetDrop';
import { Dialog, DialogDescription, DialogTitle } from '@/components/ui/Dialog';
import { playSound, setSound, soundOn } from '@/lib/demo/sound';
import { strings } from '@/lib/strings';
import { demoStrings as S } from '@/lib/strings-demo';
import { getDemo, isScript, startDemo } from './demo-store';
import { prefersReducedMotion } from './page-elements';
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

const fetchScripts = () =>
  Promise.all(DEMO_ROUTES.map(fetchScript)).then((all) =>
    all.filter((s): s is DemoScript => s !== null),
  );

/** Asked for while the pitch was still playing, so the card opens as the last mark lands. */
let early: Promise<DemoScript[]> | null = null;

/** The longest a visit waits for the pitch, when it is slow or not there. */
export const PREVIEW_LIMIT_MS = 6000;

/** Typing, reading another dialog, already in a demo or gone elsewhere: not to be interrupted. */
function busy(): boolean {
  return (
    window.location.pathname !== '/' ||
    getDemo() !== null ||
    document.querySelector('[data-scoutlens-modal]') !== null ||
    !!document.activeElement?.matches('input, textarea, select, [contenteditable="true"]')
  );
}

/** Calls `open` once the season on the live pitch has played out, unless the visitor is busy. */
export function afterSeason(open: () => void): void {
  const scripts = (early = fetchScripts());
  let over = false;
  const go = () => {
    if (over) return;
    over = true;
    clearTimeout(limit);
    void scripts.then(() => {
      if (!busy()) open();
    });
  };
  const limit = setTimeout(go, PREVIEW_LIMIT_MS);
  // With reduced motion nothing plays, so there is nothing to wait for.
  if (prefersReducedMotion()) go();
  else onSeasonLanded(go);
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
  const [sound, setSoundState] = useState(soundOn);

  useEffect(() => {
    let wanted = true;
    void (early ?? fetchScripts()).then((built) => {
      if (!wanted) return;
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
  // Looking around instead: the season plays again, this time at its own pace.
  function dismiss(): void {
    early = null;
    onClose();
    playSeason();
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && dismiss()}
      title={Q.title}
      ownTitle
      ownDescription
      initialFocus={first}
      className="demo-question max-h-[calc(100dvh-14vh)] overflow-y-auto"
    >
      <div className="grid gap-5 p-5 sm:p-6 md:grid-cols-2 md:gap-8">
        {/* On a phone the jobs come before the season, so all three are near the top. */}
        <div className="contents md:block md:space-y-4 md:self-center">
          <div className="space-y-2">
            <DialogTitle className="type-display text-2xl leading-tight sm:text-3xl">
              {Q.title}
            </DialogTitle>
            <DialogDescription className="text-base text-chalk">{Q.intro}</DialogDescription>
          </div>
          <div className="order-last space-y-1 border-t-2 border-line pt-3">
            <h3 className="type-display text-base">{Q.why}</h3>
            <p className="text-base text-chalk-2">{Q.season(scripts[0]!.season)}</p>
          </div>
        </div>
        <div className="space-y-3">
          <div>
            <h3 className="type-display text-xl">{Q.job}</h3>
            <p className="text-sm text-chalk-2">{Q.hands}</p>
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
                      early = null;
                      onClose();
                      begin(script);
                    }}
                    className="group flex w-full items-center gap-3 rounded-board border-2 border-line-strong bg-slate-2 px-3 py-3 text-left transition-colors duration-(--dur-1) hover:border-(--handle)"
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
                      <span className="num block text-sm text-chalk-2">
                        {Q.minutes(script.stops.reduce((sum, s) => sum + s.seconds, 0))}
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
            role="switch"
            aria-checked={sound}
            onClick={() => {
              setSound(!sound);
              setSoundState(!sound);
              if (!sound) playSound('kick');
            }}
            className="flex min-h-11 w-full items-center justify-center gap-3 rounded-ctl px-3 text-sm text-chalk hover:bg-slate-2"
          >
            {sound ? (
              <Volume2 aria-hidden="true" className="size-5" />
            ) : (
              <VolumeX aria-hidden="true" className="size-5" />
            )}
            <span className="flex flex-col text-left whitespace-nowrap sm:flex-row sm:gap-3">
              <span className="font-bold">{S.sound}</span>
              <span className="text-chalk-2">{Q.bestWithSound}</span>
            </span>
            <span
              aria-hidden="true"
              className={`flex h-6 w-11 items-center rounded-full border-2 p-0.5 ${sound ? 'justify-end border-(--handle) bg-magnet-yellow' : 'justify-start border-line-strong bg-slate-2'}`}
            >
              <span
                className={`size-4 rounded-full ${sound ? 'bg-magnet-yellow-ink' : 'bg-chalk-2'}`}
              />
            </span>
          </button>
          <button
            type="button"
            onClick={dismiss}
            className="mx-auto block min-h-11 rounded-ctl px-3 text-sm text-chalk-2 underline underline-offset-4 hover:text-chalk"
          >
            {Q.dismiss}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
