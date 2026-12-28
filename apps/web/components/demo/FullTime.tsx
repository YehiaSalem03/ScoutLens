'use client';

/** Full time: what really happened, the visitor's result card, and where to go next. */
import { useEffect, useState } from 'react';
import { Button, buttonClass } from '@/components/ui/Button';
import { PLAYERS } from '@/lib/demo/cast';
import { resultQuery } from '@/lib/demo/result-link';
import { copyLink } from '@/lib/share';
import { demoStrings as S } from '@/lib/strings-demo';
import type { DemoState } from './demo-store';
import { RealLife } from './RealLife';

const F = S.full;
const PORTFOLIO = 'https://yehiasalem03.github.io/';
const action = 'min-h-11 justify-center';

export function FullTime({ demo, onAnother }: { demo: DemoState; onAnother: () => void }) {
  const { script, pick, guess } = demo;
  const picked = script.candidates?.find((c) => c.key === pick) ?? script.candidates?.[0];
  // The phone's own share menu, where there is one.
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === 'function'), []);
  if (!picked) return null;

  const query = resultQuery({
    route: 'scout',
    pick: picked.key,
    ...(guess === undefined ? {} : { guess }),
  });
  const image = `/demo/card?${query}`;
  const link = () => `${script.site ?? window.location.origin}/demo/result?${query}`;
  const signed = picked.playerId === PLAYERS.gueye;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <h3 className="type-display text-base">{F.real}</h3>
        {signed && <p className="text-base font-semibold text-chalk">{F.youAgreed}</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          <RealLife id="gueyeToEverton" />
          <RealLife id="gueyeTackles" />
        </div>
      </div>
      <div className="space-y-2">
        <h3 className="type-display text-base">{F.card}</h3>
        {/* An image the server draws: nothing for next/image to resize. */}
        <img
          src={image}
          alt={S.result.alt(picked.name, picked.team, guess)}
          width={1200}
          height={630}
          className="h-auto w-full rounded-ctl border-2 border-line-strong"
        />
        <div className="flex flex-wrap gap-2">
          <a
            href={image}
            download="scoutlens-scout.png"
            className={buttonClass('secondary', 'md', action)}
          >
            {F.save}
          </a>
          <Button className={action} onClick={() => void copyLink(link())}>
            {F.copy}
          </Button>
          {canShare && (
            <Button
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
              className={buttonClass('secondary', 'md', action)}
            >
              {F.linkedIn}
            </a>
          )}
        </div>
      </div>
      <div className="space-y-1 border-t-2 border-line pt-3">
        <p className="text-lg text-chalk">{F.feedback}</p>
        <p className="text-base text-chalk-2">
          {F.builtBy} ·{' '}
          <a href={PORTFOLIO} target="_blank" rel="noreferrer" className="text-chalk underline">
            {F.portfolio}
          </a>
        </p>
      </div>
      <Button className={action} onClick={onAnother}>
        {F.another}
      </Button>
    </div>
  );
}
