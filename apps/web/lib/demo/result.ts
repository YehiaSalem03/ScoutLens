/** A shared result read back: every figure on the card comes from the data again. */
import { shortName } from '@scoutlens/shared';
import { SIDES, type DemoScript } from '@/components/demo/types';
import { demoStrings as S } from '@/lib/strings-demo';
import type { ResultQuery } from './result-link';
import { buildScript } from './script';

interface Figure {
  label: string;
  value: string;
}

/** What a result card and its shared page say. */
export interface Result {
  query: ResultQuery;
  job: string;
  title: string;
  /** The line over the name. */
  heading: string;
  /** The player picked, or the plan. */
  name: string;
  sub: string;
  figures: Figure[];
  /** The visitor's guess set against the answer, when there is one. */
  guess?: Figure;
  shared: string;
  description: string;
  alt: string;
}

type Said = Omit<Result, 'query' | 'job' | 'title'>;

function scout(script: DemoScript, { pick, guess }: ResultQuery): Said | null {
  const picked = script.candidates?.find((c) => c.key === pick);
  if (!picked) return null;
  const xg = script.stops.find((s) => s.id === 'move')?.facts['xg'];
  const target = shortName({ name: String(script.stops[0]!.facts['name']) });
  return {
    heading: S.result.picked(target),
    name: picked.name,
    sub: S.result.team(picked.team),
    figures: picked.figures.slice(0, 3),
    ...(guess !== undefined && typeof xg === 'number'
      ? { guess: { label: S.result.guess(xg), value: `${guess}%` } }
      : {}),
    shared: S.result.shared(S.routes.scout.name, picked.name),
    description: S.result.description(target),
    alt: S.result.alt(picked.name, picked.team, guess),
  };
}

function analyst(script: DemoScript, { pick, mark, guess }: ResultQuery): Said | null {
  const chosen = script.plans?.find((p) => p.key === pick);
  const facts = script.stops.find((s) => s.id === 'points')?.facts;
  if (!chosen || !facts) return null;
  const R = S.result.plan;
  const words = S.plans[chosen.id];
  const man = script.marks?.find((m) => m.key === mark);
  const team = String(facts['team']);
  return {
    heading: R.heading(team),
    name: words.title,
    sub: man ? R.marked(man.name) : '',
    figures: words.numbers(chosen.facts),
    ...(guess === undefined
      ? {}
      : { guess: { label: R.guess(Number(facts['xpts'])), value: String(guess) } }),
    shared: R.shared(S.routes.analyst.name, words.title),
    description: R.description(team),
    alt: R.alt(words.title, man?.name, guess),
  };
}

function fan(script: DemoScript, { pick, quick, guess }: ResultQuery): Said | null {
  const side = SIDES.find((s) => s.key === pick);
  const facts = script.stops.find((s) => s.id === 'champions')?.facts;
  if (!side || !facts) return null;
  const R = S.result.fan;
  const words = S.sides[side.id];
  const striker = script.strikers?.find((s) => s.key === quick);
  const xg = facts['xg'];
  return {
    heading: R.heading,
    name: words.name,
    sub: striker ? R.quickest(striker.name) : '',
    figures: words.numbers(facts),
    ...(guess !== undefined && typeof xg === 'number'
      ? { guess: { label: R.guess(xg), value: `${guess}%` } }
      : {}),
    shared: R.shared(S.routes.fan.name, words.name),
    description: R.description(String(facts['team'])),
    alt: R.alt(words.name, striker?.name, guess),
  };
}

/** Null when the data cannot build the route. */
export async function loadResult(query: ResultQuery): Promise<Result | null> {
  const script = await buildScript(query.route);
  const said = script && { scout, analyst, fan }[query.route](script, query);
  if (!said) return null;
  const route = S.routes[query.route];
  return { query, job: route.name, title: route.title, ...said };
}
