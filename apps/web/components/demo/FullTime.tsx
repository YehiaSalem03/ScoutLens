/**
 * Full time, about one of three at a time: a switch between them, its story beside its result card,
 * and the way to get in touch. Turning the switch changes all of it together. A scout's three are
 * the players, with what really happened to each and what ScoutLens had said of him; an analyst's
 * are the plans, with the figures behind each and what it warns.
 */
import { shortName } from '@scoutlens/shared';
import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button, buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { PORTFOLIO, whatsappLink } from '@/lib/contact';
import { PLAYERS } from '@/lib/demo/cast';
import { AFTERWARDS, NEXT_SEASON } from '@/lib/demo/real-life';
import { resultQuery } from '@/lib/demo/result-link';
import { fanAnswers, fanPoints, MOST } from '@/lib/demo/score';
import { copyLink } from '@/lib/share';
import { demoStrings as S } from '@/lib/strings-demo';
import { updateDemo } from './demo-actions';
import { type DemoState } from './demo-store';
import { SourceLink } from './RealLife';
import { SIDES, type ChoiceKey, type DemoCandidate, type DemoMark, type DemoPlan } from './types';

const F = S.full;
const action = 'min-h-11 justify-center';
const heading = 'type-display text-base';
const PANEL = 'demo-full-panel';
const tabId = (key: ChoiceKey) => `demo-full-tab-${key}`;

/** Who full time is about: the pick, unless the switch has been turned to another. */
export function shownCandidate({ script, pick, viewing }: DemoState): DemoCandidate | undefined {
  const of = (key: DemoState['pick']) => script.candidates?.find((c) => c.key === key);
  return of(viewing) ?? of(pick) ?? script.candidates?.[0];
}

/** The plan full time is about: the chosen one, unless the switch has been turned to another. */
export function shownPlan({ script, plan, viewing }: DemoState): DemoPlan | undefined {
  const of = (key: ChoiceKey | undefined) => script.plans?.find((p) => p.key === key);
  return of(viewing) ?? of(plan) ?? script.plans?.[0];
}

/** The side of the fan's argument full time is about: the vote, unless the switch is turned. */
export function shownSide({ vote, viewing }: DemoState): (typeof SIDES)[number] {
  return SIDES.find((s) => s.key === (viewing ?? vote)) ?? SIDES[0];
}

interface Option {
  key: ChoiceKey;
  label: string;
  /** Left off on a phone, where a long name needs the room. */
  tight?: boolean;
  /** No letter: the sides of an argument were never offered as A and B. */
  bare?: boolean;
  story: ReactNode;
}

/** The three, or two, as tabs: arrows move between them, and the one in front is the one in the tab order. */
function Switch({
  options,
  shown,
  chosen,
  intro,
  tag,
}: {
  options: readonly Option[];
  shown: ChoiceKey;
  /** The visitor's own, marked as such. */
  chosen: ChoiceKey | undefined;
  intro: string;
  tag: string;
}) {
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>): void {
    const at = options.findIndex((o) => o.key === shown);
    const to = {
      ArrowLeft: at - 1,
      ArrowRight: at + 1,
      Home: 0,
      End: options.length - 1,
    }[e.key];
    if (to === undefined) return;
    // The card's arrows move between stops; here they move between the three.
    e.preventDefault();
    e.stopPropagation();
    const next = options[(to + options.length) % options.length]!;
    updateDemo({ viewing: next.key });
    e.currentTarget.querySelector<HTMLElement>(`#${tabId(next.key)}`)?.focus();
  }
  return (
    <div className="flex flex-col gap-1 lg:flex-row lg:items-center lg:gap-4">
      <p id="demo-full-switch" className="text-sm text-chalk-2">
        {intro}
      </p>
      <div
        role="tablist"
        aria-labelledby="demo-full-switch"
        onKeyDown={onKeyDown}
        className={cn(
          'grid flex-1 gap-1 rounded-board bg-slate-2 p-1',
          options.length === 2 ? 'grid-cols-2' : 'grid-cols-3',
        )}
      >
        {options.map((o) => {
          const on = o.key === shown;
          return (
            <button
              key={o.key}
              id={tabId(o.key)}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={PANEL}
              tabIndex={on ? 0 : -1}
              onClick={() => updateDemo({ viewing: o.key })}
              // On a phone the tag goes under the name, so no name is broken up.
              className={cn(
                'flex min-h-11 min-w-0 flex-col items-center justify-center rounded-ctl px-1 py-1 text-base font-semibold sm:flex-row sm:gap-1',
                on ? 'bg-chalk text-slate' : 'text-chalk hover:bg-slate',
              )}
            >
              <span className="flex items-baseline gap-1.5">
                {!o.bare && (
                  <span
                    aria-hidden="true"
                    className={cn('num text-sm', o.tight && 'max-sm:hidden')}
                  >
                    {o.key}
                  </span>
                )}
                <span>
                  {o.label}
                  {o.key === chosen && <span className="max-sm:sr-only">,</span>}
                </span>
              </span>
              {o.key === chosen && <span className="text-sm font-normal">{tag}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Three figures, loud. */
function Loud({ figures }: { figures: readonly { value: string; label: string }[] }) {
  return (
    <dl className="grid grid-cols-3 gap-3">
      {figures.map((f) => (
        <div key={f.label} className="flex flex-col-reverse justify-end">
          <dt className="text-sm text-chalk-2">{f.label}</dt>
          <dd className="type-display num text-2xl text-chalk max-sm:leading-tight sm:whitespace-nowrap">
            {f.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Short lines, each under its own name. */
function Told({ lines }: { lines: readonly (readonly [string, string])[] }) {
  return (
    <dl data-testid="told" className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 text-sm">
      {lines.map(([label, text]) => (
        <div key={label} className="contents">
          <dt className="text-chalk-2">{label}</dt>
          <dd className="text-chalk">{text}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One plan: how strong it is, the figures behind it, what to do and what could go wrong. */
function PlanStory({ plan, man }: { plan: DemoPlan; man: DemoMark | undefined }) {
  const words = S.plans[plan.id];
  return (
    <div className="space-y-3">
      <h3 className="type-display text-2xl">{words.verdict}</h3>
      <Loud figures={words.numbers(plan.facts)} />
      <p className="text-base text-chalk">{words.advice}</p>
      <Told
        lines={[
          [S.plan.warns, words.warns(plan.facts)],
          [F.sure, words.sure(plan.facts)],
        ]}
      />
      {man && <p className="text-base font-semibold text-chalk">{F.marked(man.name)}</p>}
    </div>
  );
}

/** One side of the argument: its evidence, and what it leaves open. */
function SideStory({ side, demo }: { side: (typeof SIDES)[number]; demo: DemoState }) {
  const stop = demo.script.stops.at(-1)!;
  const words = S.sides[side.id];
  return (
    <div className="space-y-3">
      <h3 className="type-display text-2xl">{words.verdict}</h3>
      <Loud figures={words.numbers(stop.facts)} />
      <p className="text-base text-chalk">{words.text(stop.facts)}</p>
      <Told lines={[[F.against, words.open(stop.facts)]]} />
      {side.id === 'luck' && (
        <p className="text-sm text-chalk-2">
          {F.notOurs}. {F.source(NEXT_SEASON.source.name).split(':')[0]}:{' '}
          <SourceLink source={NEXT_SEASON.source}>{NEXT_SEASON.source.name}</SourceLink>
        </p>
      )}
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
          <Loud figures={after.figures} />
          <p className="text-base text-chalk">{after.text}</p>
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
        <Told
          lines={[
            [F.likes, likes],
            [F.warns, warns],
            [F.sure, sure],
          ]}
        />
      </div>
    </>
  );
}

/** The fan's answers as the quiz scores them. */
function fanResult({ script, quick, guess, race, titles }: DemoState) {
  const striker = script.strikers?.find((s) => s.playerId === quick)?.key;
  const points = fanPoints(fanAnswers(script, { striker, volley: guess, race, titles }));
  return { striker, points, score: Object.values(points).reduce((sum, p) => sum + p, 0) };
}

/** The quiz's score, loud, and where each of its points came from. */
function Score({ demo }: { demo: DemoState }) {
  const { points, score } = fanResult(demo);
  const W = S.score;
  return (
    <div
      data-testid="final-score"
      className="flex flex-col gap-x-6 gap-y-1 lg:flex-row lg:items-center"
    >
      <p className="type-display num text-3xl leading-none whitespace-nowrap text-chalk sm:text-5xl">
        {W.large(score)}
      </p>
      <div className="min-w-0">
        <p className="text-base text-chalk">{W.line(score)}</p>
        <dl className="flex flex-wrap gap-x-4 text-sm">
          {(Object.keys(MOST) as (keyof typeof MOST)[]).map((id) => (
            <div key={id} className="flex gap-1">
              <dt className="text-chalk-2">{W.parts[id]}</dt>
              <dd className="num font-semibold text-chalk">{W.part(points[id], MOST[id])}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

/** What the switch turns between, and the result card of the one in front. */
function about(demo: DemoState) {
  const { script, pick, guess } = demo;
  const guessed = guess === undefined ? {} : { guess };
  if (script.route === 'fan') {
    const vote = SIDES.find((s) => s.key === demo.vote) ?? SIDES[0];
    const { striker, score } = fanResult(demo);
    const { race, titles, club } = demo;
    const at = script.seasons?.ids.indexOf(club ?? -1) ?? -1;
    return {
      route: 'fan' as const,
      shown: shownSide(demo).key,
      chosen: demo.vote,
      intro: F.bothSides,
      tag: F.yourVoteTag,
      options: SIDES.map((side) => ({
        key: side.key,
        label: S.sides[side.id].name,
        bare: true,
        story: <SideStory side={side} demo={demo} />,
      })),
      // The card carries their own vote, whichever side the switch is on, and their answers, from
      // which the score is worked out again.
      query: resultQuery({
        route: 'fan',
        pick: vote.key,
        ...(striker ? { quick: striker } : {}),
        ...guessed,
        ...(race === undefined ? {} : { race }),
        ...(titles === undefined ? {} : { titles }),
        ...(club === undefined ? {} : { club }),
      }),
      alt: S.result.fan.altScore(
        score,
        S.sides[vote.id].name,
        at < 0 ? undefined : script.seasons!.names[at],
      ),
    };
  }
  if (script.route === 'analyst') {
    const shown = shownPlan(demo);
    if (!shown) return null;
    const man = script.marks?.find((m) => m.key === demo.mark);
    return {
      route: 'analyst' as const,
      shown: shown.key,
      chosen: demo.plan,
      intro: F.otherPlans,
      tag: F.yourPlanTag,
      options: (script.plans ?? []).map((p) => ({
        key: p.key,
        label: S.plans[p.id].short,
        tight: true,
        story: <PlanStory plan={p} man={man} />,
      })),
      query: resultQuery({
        route: 'analyst',
        pick: shown.key,
        ...(demo.mark ? { mark: demo.mark } : {}),
        ...guessed,
      }),
      alt: S.result.plan.alt(S.plans[shown.id].title, man?.name, guess),
    };
  }
  const shown = shownCandidate(demo);
  if (!shown) return null;
  return {
    route: 'scout' as const,
    shown: shown.key,
    chosen: pick,
    intro: F.others,
    tag: F.yourPickTag,
    options: (script.candidates ?? []).map((c) => ({
      key: c.key,
      label: shortName({ name: c.name }),
      story: <Story candidate={c} picked={c.key === pick} />,
    })),
    query: resultQuery({ route: 'scout', pick: shown.key, ...guessed }),
    alt: S.result.alt(shown.name, shown.team, guess),
  };
}

export function FullTime({ demo }: { demo: DemoState }) {
  const { script } = demo;
  // The phone's own share menu, where there is one.
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === 'function'), []);

  const told = about(demo);
  if (!told) return null;

  const { route, shown, options, query } = told;
  const image = `/demo/card?${query}`;
  const link = () => `${script.site ?? window.location.origin}/demo/result?${query}`;

  return (
    <div className="space-y-4">
      {route === 'fan' && <Score demo={demo} />}
      <Switch
        options={options}
        shown={shown}
        chosen={told.chosen}
        intro={told.intro}
        tag={told.tag}
      />
      <div
        role="tabpanel"
        id={PANEL}
        aria-labelledby={tabId(shown)}
        className="grid gap-4 lg:grid-cols-2 lg:gap-8"
      >
        {/* Side by side, the three stories share one place, so turning the switch moves nothing. */}
        <div className="grid min-w-0">
          {options.map((o) => (
            <div
              key={o.key}
              data-testid={`story-${o.key}`}
              aria-hidden={o.key !== shown}
              inert={o.key !== shown}
              className={cn(
                'space-y-4 [grid-area:1/1]',
                o.key !== shown && 'invisible max-lg:hidden',
              )}
            >
              {o.story}
            </div>
          ))}
        </div>
        <div className="min-w-0 space-y-2">
          {/* An image the server draws: nothing for next/image to resize. */}
          <img
            key={image}
            src={image}
            alt={told.alt}
            width={1200}
            height={630}
            className="h-auto w-full rounded-ctl"
          />
          <div className="flex flex-wrap gap-2">
            <a
              href={image}
              download={`scoutlens-${route}.png`}
              className={buttonClass('secondary', 'sm', action)}
            >
              {F.save}
            </a>
            <Button size="sm" className={action} onClick={() => void copyLink(link())}>
              {route === 'fan' ? S.score.challenge : F.copy}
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
            href={whatsappLink(F.message(S.routes[route].name))}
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
