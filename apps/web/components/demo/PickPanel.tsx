'use client';

/**
 * The blind pick: three cards of numbers. Choosing one turns all three over to show who they were.
 * The back of a card is not in the page until then.
 */
import { cn } from '@/components/ui/cn';
import { buttonClass } from '@/components/ui/Button';
import { demoStrings as S } from '@/lib/strings-demo';
import type { DemoCandidate } from './types';

const P = S.pick;

function Front({
  candidate,
  onPick,
}: {
  candidate: DemoCandidate;
  onPick: (key: DemoCandidate['key']) => void;
}) {
  return (
    <>
      <p className="flex flex-col items-center gap-1">
        <span className="type-display flex size-10 items-center justify-center rounded-full bg-magnet-neutral text-lg text-magnet-ink shadow-magnet">
          {candidate.key}
        </span>
        <span className="sr-only">{P.player(candidate.key)}</span>
      </p>
      <dl className="grid flex-1 content-start gap-1.5 sm:grid-cols-2">
        {candidate.figures.map((f) => (
          <div key={f.label} className="flex flex-col-reverse">
            <dt className="text-xs text-chalk-2">{f.label}</dt>
            <dd className="num text-base font-bold text-chalk sm:text-lg">{f.value}</dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        data-pick={candidate.key}
        data-answer
        onClick={() => onPick(candidate.key)}
        className={buttonClass('primary', 'md', 'min-h-11 w-full justify-center')}
      >
        {P.choose(candidate.key)}
      </button>
    </>
  );
}

function Back({ candidate, chosen }: { candidate: DemoCandidate; chosen: boolean }) {
  return (
    <>
      <p className="flex flex-col items-center gap-1">
        <span
          aria-hidden="true"
          className={cn(
            'type-display flex size-10 items-center justify-center rounded-full text-lg shadow-magnet',
            chosen ? 'bg-magnet-red text-magnet-ink' : 'bg-magnet-neutral text-magnet-ink',
          )}
        >
          {candidate.key}
        </span>
        {chosen && <span className="text-sm font-bold text-chalk">{P.yours}</span>}
      </p>
      <div className="space-y-1">
        <p className="type-display text-sm leading-tight text-chalk sm:text-xl">{candidate.name}</p>
        <p className="text-sm text-chalk-2">{candidate.team}</p>
      </div>
      <dl className="space-y-2 text-sm">
        <div>
          <dt className="text-chalk-2">{P.likes}</dt>
          <dd className="text-chalk">{candidate.verdict.likes}</dd>
        </div>
        <div>
          <dt className="text-chalk-2">{P.warns}</dt>
          <dd className="text-chalk">{candidate.verdict.warns}</dd>
        </div>
      </dl>
    </>
  );
}

export function PickPanel({
  candidates,
  picked,
  onPick,
  search,
  onSearch,
}: {
  candidates: readonly DemoCandidate[];
  picked: DemoCandidate['key'] | undefined;
  onPick: (key: DemoCandidate['key']) => void;
  /** The shortlist's search on Home, offered once the names are out. */
  search?: string;
  onSearch?: () => void;
}) {
  const chosen = candidates.find((c) => c.key === picked);
  const face =
    'demo-face flex flex-col gap-3 rounded-board border-2 bg-slate-2 p-1.5 text-center sm:p-3';
  return (
    <div className="space-y-2">
      <ul className="grid grid-cols-3 gap-2 sm:gap-3">
        {candidates.map((c) => (
          <li key={c.key} data-testid={`pick-${c.key}`} className="demo-flip">
            <div className="demo-flip-inner" data-turned={picked ? '' : undefined}>
              <div
                className={cn(face, 'border-line-strong')}
                inert={!!picked}
                aria-hidden={!!picked}
              >
                <Front candidate={c} onPick={onPick} />
              </div>
              {picked && (
                <div
                  className={cn(
                    face,
                    'demo-face-back',
                    c.key === picked ? 'border-(--handle)' : 'border-line-strong',
                  )}
                >
                  <Back candidate={c} chosen={c.key === picked} />
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
      <p className="text-sm text-chalk-2">{P.scale}</p>
      {chosen && search && (
        <p className="text-sm">
          <a
            href={search}
            onClick={(e) => {
              // A new tab is the browser's to open; here the demo steps aside first.
              if (e.ctrlKey || e.metaKey || e.shiftKey) return;
              e.preventDefault();
              onSearch?.();
            }}
            className="inline-flex min-h-11 items-center text-chalk underline underline-offset-4"
          >
            {S.shortlist.search}
          </a>
        </p>
      )}
      <p role="status" className="sr-only">
        {chosen ? P.picked(chosen.name, chosen.team) : ''}
      </p>
    </div>
  );
}
