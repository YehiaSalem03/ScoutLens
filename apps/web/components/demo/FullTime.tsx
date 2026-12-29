/**
 * Full time, about one of the three at a time: a switch between them, what really happened to him
 * and what ScoutLens had said of him beside his result card, and the way to get in touch. Turning
 * the switch changes all of it together.
 */
import { shortName } from '@scoutlens/shared';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { Button, buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { PORTFOLIO, whatsappLink } from '@/lib/contact';
import { PLAYERS } from '@/lib/demo/cast';
import { AFTERWARDS } from '@/lib/demo/real-life';
import { resultQuery } from '@/lib/demo/result-link';
import { copyLink } from '@/lib/share';
import { demoStrings as S } from '@/lib/strings-demo';
import { updateDemo, type DemoState } from './demo-store';
import { SourceLink } from './RealLife';
import type { DemoCandidate } from './types';

const F = S.full;
const action = 'min-h-11 justify-center';
const heading = 'type-display text-base';
const PANEL = 'demo-full-panel';
const tabId = (key: DemoCandidate['key']) => `demo-full-tab-${key}`;

/** Who full time is about: the pick, unless the switch has been turned to another. */
export function shownCandidate({ script, pick, viewing }: DemoState): DemoCandidate | undefined {
  const of = (key: DemoState['pick']) => script.candidates?.find((c) => c.key === key);
  return of(viewing) ?? of(pick) ?? script.candidates?.[0];
}

/** The three as tabs: arrows move between them, and the one in front is the one in the tab order. */
function Switch({
  candidates,
  shown,
  pick,
}: {
  candidates: readonly DemoCandidate[];
  shown: DemoCandidate;
  pick: DemoState['pick'];
}) {
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>): void {
    const at = candidates.findIndex((c) => c.key === shown.key);
    const to = {
      ArrowLeft: at - 1,
      ArrowRight: at + 1,
      Home: 0,
      End: candidates.length - 1,
    }[e.key];
    if (to === undefined) return;
    // The card's arrows move between stops; here they move between the three.
    e.preventDefault();
    e.stopPropagation();
    const next = candidates[(to + candidates.length) % candidates.length]!;
    updateDemo({ viewing: next.key });
    e.currentTarget.querySelector<HTMLElement>(`#${tabId(next.key)}`)?.focus();
  }
  return (
    <div className="flex flex-col gap-1 lg:flex-row lg:items-center lg:gap-4">
      <p id="demo-full-switch" className="text-sm text-chalk-2">
        {F.others}
      </p>
      <div
        role="tablist"
        aria-labelledby="demo-full-switch"
        onKeyDown={onKeyDown}
        className="grid flex-1 grid-cols-3 gap-1 rounded-board bg-slate-2 p-1"
      >
        {candidates.map((c) => {
          const on = c.key === shown.key;
          return (
            <button
              key={c.key}
              id={tabId(c.key)}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={PANEL}
              tabIndex={on ? 0 : -1}
              onClick={() => updateDemo({ viewing: c.key })}
              // On a phone "your pick" goes under the name, so no name is broken up.
              className={cn(
                'flex min-h-11 min-w-0 flex-col items-center justify-center rounded-ctl px-1 py-1 text-base font-semibold sm:flex-row sm:gap-1',
                on ? 'bg-chalk text-slate' : 'text-chalk hover:bg-slate',
              )}
            >
              <span className="flex items-baseline gap-1.5">
                <span aria-hidden="true" className="num text-sm">
                  {c.key}
                </span>
                <span>
                  {shortName({ name: c.name })}
                  {c.key === pick && <span className="max-sm:sr-only">,</span>}
                </span>
              </span>
              {c.key === pick && <span className="text-sm font-normal">{F.yourPickTag}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** What became of one of them, and what ScoutLens had said of him. */
function Story({ candidate, picked }: { candidate: DemoCandidate; picked: boolean }) {
  const after = AFTERWARDS[candidate.playerId];
  const { likes, warns, sure } = candidate.verdict;
  return (
    <>
      {after && (
        <div className="space-y-2">
          <h3 className="type-display text-2xl">{after.verdict}</h3>
          {picked && candidate.playerId === PLAYERS.gueye && (
            <p className="text-base font-semibold text-chalk">{F.youAgreed}</p>
          )}
          <dl className="grid grid-cols-3 gap-3">
            {after.figures.map((f) => (
              <div key={f.label} className="flex flex-col-reverse justify-end">
                <dt className="text-sm text-chalk-2">{f.label}</dt>
                <dd className="type-display num text-2xl whitespace-nowrap text-chalk">
                  {f.value}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-base text-chalk">
            {after.text}
            {candidate.playerId === PLAYERS.kirchhoff && (
              <strong className="font-semibold"> {F.noInjuries}</strong>
            )}
          </p>
          <p className="text-sm text-chalk-2">
            {F.notOurs}. {F.sources}{' '}
            {after.sources.map((source, i) => (
              <span key={source.url}>
                {i > 0 && ', '}
                <SourceLink source={source}>{source.name}</SourceLink>
              </span>
            ))}
          </p>
        </div>
      )}
      <div className="space-y-1">
        <h3 className={heading}>{F.told}</h3>
        <dl data-testid="told" className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 text-sm">
          {(
            [
              [F.likes, likes],
              [F.warns, warns],
              [F.sure, sure],
            ] as const
          ).map(([label, text]) => (
            <div key={label} className="contents">
              <dt className="text-chalk-2">{label}</dt>
              <dd className="text-chalk">{text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  );
}

export function FullTime({ demo }: { demo: DemoState }) {
  const { script, pick, guess } = demo;
  const shown = shownCandidate(demo);
  // The phone's own share menu, where there is one.
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === 'function'), []);

  if (!shown) return null;

  const candidates = script.candidates ?? [];
  const query = resultQuery({
    route: 'scout',
    pick: shown.key,
    ...(guess === undefined ? {} : { guess }),
  });
  const image = `/demo/card?${query}`;
  const link = () => `${script.site ?? window.location.origin}/demo/result?${query}`;

  return (
    <div className="space-y-4">
      <Switch candidates={candidates} shown={shown} pick={pick} />
      <div
        role="tabpanel"
        id={PANEL}
        aria-labelledby={tabId(shown.key)}
        className="grid gap-4 lg:grid-cols-2 lg:gap-8"
      >
        {/* Side by side, the three stories share one place, so turning the switch moves nothing. */}
        <div className="grid min-w-0">
          {candidates.map((c) => (
            <div
              key={c.key}
              data-testid={`story-${c.key}`}
              aria-hidden={c.key !== shown.key}
              inert={c.key !== shown.key}
              className={cn(
                'space-y-4 [grid-area:1/1]',
                c.key !== shown.key && 'invisible max-lg:hidden',
              )}
            >
              <Story candidate={c} picked={c.key === pick} />
            </div>
          ))}
        </div>
        <div className="min-w-0 space-y-2">
          {/* An image the server draws: nothing for next/image to resize. */}
          <img
            key={image}
            src={image}
            alt={S.result.alt(shown.name, shown.team, guess)}
            width={1200}
            height={630}
            className="h-auto w-full rounded-ctl"
          />
          <div className="flex flex-wrap gap-2">
            <a
              href={image}
              download="scoutlens-scout.png"
              className={buttonClass('secondary', 'sm', action)}
            >
              {F.save}
            </a>
            <Button size="sm" className={action} onClick={() => void copyLink(link())}>
              {F.copy}
            </Button>
            {canShare && (
              <Button
                size="sm"
                className={action}
                // Closing the share menu without sending rejects; there is nothing to say then.
                onClick={() => void navigator.share({ url: link() }).catch(() => {})}
              >
                {F.share}
              </Button>
            )}
            {script.site && (
              <a
                href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(link())}`}
                target="_blank"
                rel="noreferrer"
                className={buttonClass('secondary', 'sm', action)}
              >
                {F.linkedIn}
              </a>
            )}
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-3 border-y-2 border-line py-3 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
        <div className="min-w-0">
          <h3 className={heading}>{F.contact}</h3>
          <p className="text-sm text-chalk">{F.warmly}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <a
            href={whatsappLink(F.message(S.routes[script.route].name))}
            target="_blank"
            rel="noreferrer"
            className={buttonClass('primary', 'md', action)}
          >
            {F.whatsapp}
          </a>
          <a
            href={PORTFOLIO}
            target="_blank"
            rel="noreferrer"
            className={buttonClass('secondary', 'md', action)}
          >
            {F.portfolio}
          </a>
        </div>
      </div>
    </div>
  );
}
