/**
 * Where to hurt them: three plans with their evidence face down. Choosing one turns all three
 * over, each with what the data likes and what it warns, and the strongest is said to be so.
 */
import { buttonClass } from '@/components/ui/Button';
import { demoStrings as S } from '@/lib/strings-demo';
import { FlipCards } from './FlipCards';
import type { ChoiceKey, DemoPlan } from './types';

const P = S.plan;

function Front({ plan, onChoose }: { plan: DemoPlan; onChoose: (key: ChoiceKey) => void }) {
  const words = S.plans[plan.id];
  return (
    <>
      <div className="flex-1 space-y-1 pt-1">
        <p className="type-display text-lg leading-tight text-chalk">{words.title}</p>
        <p className="text-sm text-chalk-2">{words.idea}</p>
      </div>
      <button
        type="button"
        data-plan={plan.key}
        data-answer
        aria-label={P.choose(words.short, words.title)}
        onClick={() => onChoose(plan.key)}
        className={buttonClass('primary', 'md', 'min-h-11 w-full justify-center')}
      >
        {words.short}
      </button>
    </>
  );
}

function Back({ plan, chosen }: { plan: DemoPlan; chosen: boolean }) {
  const words = S.plans[plan.id];
  return (
    <>
      <div className="space-y-1">
        <p className="type-display text-lg leading-tight text-chalk">{words.title}</p>
        {chosen && <p className="text-sm font-bold text-chalk">{P.yours}</p>}
        {plan.strongest && (
          <p className="mx-auto w-fit rounded-token bg-magnet-yellow px-2 text-sm font-bold text-magnet-yellow-ink">
            {P.strongest}
          </p>
        )}
      </div>
      <dl className="space-y-2 text-sm">
        <div>
          <dt className="text-chalk-2">{P.likes}</dt>
          <dd className="text-chalk">{words.likes(plan.facts)}</dd>
        </div>
        <div>
          <dt className="text-chalk-2">{P.warns}</dt>
          <dd className="text-chalk">{words.warns(plan.facts)}</dd>
        </div>
      </dl>
    </>
  );
}

export function PlanPanel({
  plans,
  chosen,
  onChoose,
}: {
  plans: readonly DemoPlan[];
  chosen: ChoiceKey | undefined;
  onChoose: (key: ChoiceKey) => void;
}) {
  const picked = plans.find((p) => p.key === chosen);
  return (
    <div className="space-y-2">
      <FlipCards
        testid="plan"
        className="sm:grid-cols-3"
        chosen={chosen}
        cards={plans.map((plan) => ({
          key: plan.key,
          front: <Front plan={plan} onChoose={onChoose} />,
          back: () => <Back plan={plan} chosen={plan.key === chosen} />,
        }))}
      />
      <p role="status" className="sr-only">
        {picked ? P.chosen(S.plans[picked.id].title) : ''}
      </p>
    </div>
  );
}
