/**
 * Full time, about one of the three: what really happened to him, what ScoutLens had said of him,
 * the two passed on, the result card and the way to get in touch. "What if" turns all of it to
 * another of the three.
 */
import { shortName } from '@scoutlens/shared';
import { useEffect, useRef, useState } from 'react';
import { Button, buttonClass } from '@/components/ui/Button';
import { PORTFOLIO, whatsappLink } from '@/lib/contact';
import { PLAYERS } from '@/lib/demo/cast';
import { AFTERWARDS, REAL_LIFE } from '@/lib/demo/real-life';
import { resultQuery } from '@/lib/demo/result-link';
import { copyLink } from '@/lib/share';
import { demoStrings as S } from '@/lib/strings-demo';
import { updateDemo, type DemoState } from './demo-store';
import { RealLife, RealLifeSource } from './RealLife';
import type { DemoCandidate } from './types';

const F = S.full;
const action = 'min-h-11 justify-center';
const heading = 'type-display text-base';

const short = (c: DemoCandidate) => shortName({ name: c.name });

/** Who full time is about: the pick, unless "what if" has turned it to another. */
export function shownCandidate({ script, pick, viewing }: DemoState): DemoCandidate | undefined {
  const of = (key: DemoState['pick']) => script.candidates?.find((c) => c.key === key);
  return of(viewing) ?? of(pick) ?? script.candidates?.[0];
}

export function FullTime({ demo, onAnother }: { demo: DemoState; onAnother: () => void }) {
  const { script, pick, guess } = demo;
  const shown = shownCandidate(demo);
  // The phone's own share menu, where there is one.
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === 'function'), []);

  // Turned to another player: start again at the top, where his story begins.
  const top = useRef<HTMLHeadingElement>(null);
  const [turned, setTurned] = useState(false);
  useEffect(() => {
    if (!turned) return;
    setTurned(false);
    top.current?.focus({ preventScroll: true });
    top.current?.closest('[role="dialog"]')?.scrollTo?.({ top: 0 });
  }, [turned]);

  if (!shown) return null;

  const others = script.candidates?.filter((c) => c.key !== shown.key) ?? [];
  const query = resultQuery({
    route: 'scout',
    pick: shown.key,
    ...(guess === undefined ? {} : { guess }),
  });
  const image = `/demo/card?${query}`;
  const link = () => `${script.site ?? window.location.origin}/demo/result?${query}`;
  const agreed = shown.key === pick && shown.playerId === PLAYERS.gueye;
  const facts = AFTERWARDS[shown.playerId] ?? [];

  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
      <div className="min-w-0 space-y-3">
        <div className="space-y-2">
          <h3 ref={top} tabIndex={-1} className={heading}>
            {F.real}
          </h3>
          {agreed && <p className="text-base font-semibold text-chalk">{F.youAgreed}</p>}
          <div className={facts.length > 1 ? 'grid gap-2 sm:grid-cols-2' : ''}>
            {facts.map((id) => (
              <RealLife key={id} id={id} />
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <h3 className={heading}>{F.told}</h3>
          <dl data-testid="told" className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 text-sm">
            {(
              [
                [F.likes, shown.verdict.likes],
                [F.warns, shown.verdict.warns],
                [F.sure, shown.verdict.sure],
              ] as const
            ).map(([label, text]) => (
              <div key={label} className="contents">
                <dt className="text-chalk-2">{label}</dt>
                <dd className="text-chalk">{text}</dd>
              </div>
            ))}
          </dl>
          {shown.playerId === PLAYERS.kirchhoff && (
            <p className="text-sm font-semibold text-chalk">{F.noInjuries}</p>
          )}
        </div>
        <div className="space-y-2 border-t-2 border-line pt-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h3 className={heading}>{F.passed}</h3>
            <p className="text-sm text-chalk-2">{F.notOurs}</p>
          </div>
          <ul data-testid="passed" className="space-y-1.5">
            {others.map((c) => {
              const id = AFTERWARDS[c.playerId]?.[0];
              return (
                id && (
                  <li key={c.key} className="text-sm text-chalk">
                    {REAL_LIFE[id].text} <RealLifeSource id={id} />
                  </li>
                )
              );
            })}
          </ul>
          <div className="flex flex-wrap gap-2">
            {others.map((c) => (
              <Button
                key={c.key}
                size="sm"
                className={action}
                onClick={() => {
                  updateDemo({ viewing: c.key });
                  setTurned(true);
                }}
              >
                {c.key === pick ? F.yourPick(short(c)) : F.whatIf(short(c))}
              </Button>
            ))}
          </div>
        </div>
      </div>
      <div className="min-w-0 space-y-3">
        <div className="space-y-2">
          <h3 className={heading}>{F.card}</h3>
          {/* An image the server draws: nothing for next/image to resize. */}
          <img
            src={image}
            alt={S.result.alt(shown.name, shown.team, guess)}
            width={1200}
            height={630}
            className="h-auto w-full rounded-ctl border-2 border-line-strong"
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
        <div className="space-y-2 border-t-2 border-line pt-3">
          <h3 className={heading}>{F.contact}</h3>
          <p className="text-sm text-chalk">{F.warmly}</p>
          <div className="flex flex-wrap gap-2">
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-chalk-2">{F.builtBy}</p>
            <Button size="sm" className={action} onClick={onAnother}>
              {F.another}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
