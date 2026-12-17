import type { Metadata } from 'next';
import { TUNABLES } from '@scoutlens/shared';
import {
  DataSection,
  DecisionsSection,
  EvalSection,
  HonestSection,
  ReliabilitySection,
  SectionNav,
  SpeedSection,
  XgSection,
} from '@/components/methods/Sections';
import { ModelsSection } from '@/components/methods/ModelCards';
import { methods } from '@/components/methods/methods-data';
import { fetchMeta } from '@/lib/api';
import { strings } from '@/lib/strings';

const M = strings.methods;

export const metadata: Metadata = {
  title: strings.og.title(M.title),
  description: M.description,
};

/** How it works (server shell): the data, the xG model, the metric reliability, and how the assistant is checked and tested. */
export default async function HowItWorksPage() {
  const meta = await fetchMeta().catch(() => null);
  const contents = [
    { id: 'data', title: M.data.title },
    { id: 'xg', title: M.xg.title },
    { id: 'models', title: M.models.title },
    { id: 'reliability', title: M.reliability.title },
    { id: 'honest', title: M.honest.title },
    { id: 'evals', title: M.evals.title },
    { id: 'speed', title: M.speed.title },
    { id: 'decisions', title: M.decisions.title },
  ];
  return (
    <div className="mx-auto max-w-5xl space-y-10">
      <header className="space-y-3 border-b-2 border-line pb-5">
        <h1 className="text-3xl">{M.title}</h1>
        <p className="max-w-prose text-base text-chalk-2">{M.intro}</p>
        <SectionNav ids={contents} />
      </header>
      <DataSection meta={meta} />
      <XgSection xg={methods.xg} />
      <ModelsSection models={methods.models} />
      <ReliabilitySection
        targetR={TUNABLES.reliability.targetR.value}
        seasonMinutes={TUNABLES.reliability.seasonMinutes.value}
      />
      <HonestSection />
      <EvalSection runs={methods.evals} />
      <SpeedSection perf={methods.performance} />
      <DecisionsSection />
    </div>
  );
}
