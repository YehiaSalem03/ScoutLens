'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatClock } from '@/components/replay/replay-model';
import { playerHref } from '@/components/replay/follow-model';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { Term } from '@/components/ui/Term';
import type { Moment } from '@/lib/api';
import { strings } from '@/lib/strings';
import { MomentPitch, SHOT_COLOR, SIDE_COLOR } from './MomentPitch';
import {
  bestPassXt,
  hiddenSteps,
  momentFacts,
  momentLabel,
  momentTitle,
  nameOf,
  plainText,
  stepParts,
  stepSide,
  type Part,
} from './moments-model';

const M = strings.replay.moments;

/** Time on each step while the move plays: long enough to read one short sentence's lead. */
const STEP_MS = 900;

function Words({ parts, comp }: { parts: readonly Part[]; comp: string }) {
  return (
    <>
      {parts.map((part, i) =>
        typeof part === 'string' ? (
          part
        ) : (
          <Link
            key={i}
            href={playerHref(part.player_id, comp)}
            className="underline decoration-chalk-2 decoration-dotted underline-offset-2 hover:decoration-solid"
          >
            {part.name}
          </Link>
        ),
      )}
    </>
  );
}

/** A short line as it looks on the pitch, for the legend. */
function LineKey({ color, dashed, label }: { color: string; dashed?: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <svg aria-hidden="true" viewBox="0 0 24 4" className="h-1 w-6">
        <path d="M0 2h24" stroke={color} strokeWidth="3" strokeDasharray={dashed ? '6 4' : ''} />
      </svg>
      {label}
    </span>
  );
}

function PositionList({ moment, comp }: { moment: Moment; comp: string }) {
  const own = SIDE_COLOR[moment.side];
  const other = SIDE_COLOR[moment.side === 'home' ? 'away' : 'home'];
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-3 rounded-full" style={{ background: own }} />
          {M.positions.teammate}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-3 rounded-full border-2"
            style={{ borderColor: other }}
          />
          {M.positions.opponent}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-3 border-2 border-chalk-2" />
          {M.positions.keeper}
        </span>
      </p>
      <p>{M.positions.note}</p>
      <details>
        <summary className="cursor-pointer text-chalk">{M.positions.listLabel}</summary>
        <ul aria-label={M.positions.listLabel} className="mt-1 columns-1 sm:columns-2">
          {moment.positions?.map((p, i) => (
            <li key={i}>
              {p.player ? (
                <Words comp={comp} parts={[p.player, M.positions.mark('', p.teammate, p.keeper)]} />
              ) : (
                M.positions.mark(M.unknownPlayer, p.teammate, p.keeper)
              )}
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

/**
 * One moment told step by step. `step` is the single source for the drawing, the list and the
 * counter; null is the whole move at rest. The screen mounts a new story for each moment, so
 * choosing another one stops the play timer and starts from the whole move.
 */
export function MomentStory({
  moment,
  teamNames,
  comp,
}: {
  moment: Moment;
  teamNames: Record<Moment['side'], string>;
  comp: string;
}) {
  const [step, setStep] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [played, setPlayed] = useState(false);
  const [showEarlier, setShowEarlier] = useState(false);
  // Said aloud only for Previous and Next: during play it would talk over itself.
  const [announcement, setAnnouncement] = useState('');

  const total = moment.steps.length;
  const hidden = hiddenSteps(total);
  const expanded = showEarlier || (step !== null && step <= hidden);

  useEffect(() => {
    if (!playing) return;
    const stop = () => {
      if (document.visibilityState === 'hidden') setPlaying(false);
    };
    document.addEventListener('visibilitychange', stop);
    const timer = setTimeout(() => {
      const next = Math.min(total, (step ?? 0) + 1);
      setStep(next);
      if (next < total) return;
      setPlaying(false);
      setPlayed(true);
    }, STEP_MS);
    return () => {
      document.removeEventListener('visibilitychange', stop);
      clearTimeout(timer);
    };
  }, [playing, step, total]);

  const show = (n: number) => {
    setPlaying(false);
    setAnnouncement('');
    // Stepping back into the folded part opens it, and it stays open.
    if (n <= hidden) setShowEarlier(true);
    setStep(n);
  };
  const move = (n: number) => {
    if (n < 1 || n > total) return;
    show(n);
    setAnnouncement(M.announce(n, total, plainText(stepParts(moment, n - 1))));
  };
  const togglePlay = () => {
    setAnnouncement('');
    if (playing) {
      setPlaying(false);
      return;
    }
    if (step === null || step >= total) {
      if (hidden > 0) setShowEarlier(true);
      setStep(1);
      if (total === 1) return setPlayed(true);
    }
    setPlaying(true);
  };

  const team = teamNames[moment.side];
  const who = nameOf(moment.player);
  const clock = formatClock(moment.minute, moment.second);
  const summary = M.summary(
    momentLabel(moment),
    team,
    clock,
    total,
    (moment.own_goal ? M.endOwnGoal : moment.goal ? M.endGoal : M.endShot)(who),
  );
  const facts = momentFacts(moment);
  const pitch = { moment, current: step, expanded, label: summary };
  const atShot = step === total;

  return (
    <div
      data-testid="moment-story"
      data-demo="moment"
      data-demo-done={played ? '' : undefined}
      className="min-w-0 space-y-3"
    >
      <div className="space-y-1">
        <h3 className="text-lg font-semibold">
          <span className="num">{clock}</span>{' '}
          {moment.player ? <Words comp={comp} parts={[moment.player]} /> : team}
          {moment.goal && (
            <>
              {', '}
              <span className="text-chalk">{moment.own_goal ? M.ownGoal : M.goal}</span>
              <span className="ml-2 text-base font-normal text-chalk-2">
                {M.score(
                  teamNames.home,
                  moment.score_after.home,
                  moment.score_after.away,
                  teamNames.away,
                )}
              </span>
            </>
          )}
        </h3>
        <p data-testid="moment-header" className="text-base text-chalk-2">
          <span className="text-chalk">
            <Words comp={comp} parts={momentTitle(moment)} />
          </span>
          {facts.length > 0 && `. ${facts.join(', ')}`}
          {moment.xg !== null && (
            <>
              {/* The demo asks for a guess before showing this. */}
              <span data-demo-xg="">
                {facts.length > 0 ? ', ' : '. '}
                <Term id="xg">{M.xg(moment.xg)}</Term>
              </span>
            </>
          )}
        </p>
      </div>

      <div data-demo="moment-pitch" className="max-w-sm sm:max-w-3xl">
        <MomentPitch {...pitch} orientation="vertical" className="sm:hidden" />
        <MomentPitch {...pitch} orientation="horizontal" className="hidden sm:block" />
      </div>

      <div role="group" aria-label={M.controlsLabel} className="flex flex-wrap items-center gap-2">
        {/* aria-disabled, not disabled: a button that reaches the end keeps the keyboard focus. */}
        <Button
          onClick={() => move(step === null ? total : step - 1)}
          aria-disabled={step === 1}
          className="aria-disabled:opacity-60"
        >
          {M.previous}
        </Button>
        <Button variant="primary" onClick={togglePlay} data-demo="play-move">
          {playing ? M.pause : M.play}
        </Button>
        <Button
          onClick={() => move(step === null ? 1 : step + 1)}
          aria-disabled={step === total}
          className="aria-disabled:opacity-60"
        >
          {M.next}
        </Button>
        <span data-testid="moment-position" className="num text-sm text-chalk-2">
          {M.position(step, total)}
        </span>
      </div>
      <p aria-live="polite" data-testid="moment-announcement" className="sr-only">
        {announcement}
      </p>

      <div className="space-y-1 text-sm text-chalk-2">
        <p>
          {M.direction(team)} <span className="sm:hidden">{M.directionUp}</span>
          <span className="hidden sm:inline">{M.directionRight}</span>
        </p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <LineKey color={SIDE_COLOR[moment.side]} label={M.legend.pass} />
          <LineKey color={SIDE_COLOR[moment.side]} dashed label={M.legend.carry} />
          <LineKey color={SHOT_COLOR} label={M.legend.shot} />
        </p>
        {atShot &&
          (moment.positions ? (
            <PositionList moment={moment} comp={comp} />
          ) : (
            <p>{M.positions.missing}</p>
          ))}
        {!atShot && moment.positions && <p>{M.positions.later}</p>}
      </div>

      {hidden > 0 && (
        <Button
          size="sm"
          aria-expanded={expanded}
          onClick={() => {
            // Folding away the step being shown would leave the drawing with no text.
            if (expanded && step !== null && step <= hidden) {
              setPlaying(false);
              setStep(null);
            }
            setShowEarlier(!expanded);
          }}
        >
          {expanded ? M.hideEarlier : M.showEarlier(hidden)}
        </Button>
      )}
      <ol aria-label={M.stepsLabel} className="space-y-1">
        {moment.steps.map((s, i) => {
          if (!expanded && s.n <= hidden) return null;
          const xt = s.n === moment.best_pass_step ? bestPassXt(s) : null;
          return (
            <li
              key={s.n}
              aria-current={step === s.n ? 'step' : undefined}
              className={cn(
                'flex items-start gap-3 rounded-ctl border px-2 py-1.5',
                step === s.n ? 'border-line-strong bg-slate-2' : 'border-transparent',
              )}
            >
              <button
                type="button"
                aria-label={M.showStep(s.n)}
                onClick={() => show(s.n)}
                className={cn(
                  'num flex size-7 shrink-0 items-center justify-center rounded-token text-sm font-bold text-magnet-ink shadow-magnet',
                  stepSide(moment, s) === 'home' ? 'bg-magnet-red' : 'bg-magnet-blue',
                )}
              >
                {s.n}
              </button>
              <div className="min-w-0 pt-0.5">
                <p data-testid="moment-sentence">
                  <Words comp={comp} parts={stepParts(moment, i)} />
                </p>
                {xt !== null && (
                  <p className="text-sm text-chalk-2">
                    {M.bestPass(xt.toFixed(xt < 0.01 ? 3 : 2))} <Term id="xt">{M.xt}</Term>
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
