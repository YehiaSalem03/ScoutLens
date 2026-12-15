'use client';

import { ARCHETYPES, type Archetype } from '@scoutlens/shared';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/components/ui/cn';
import { serialisePairs } from '@/lib/home-params';
import { strings } from '@/lib/strings';
import { useHomeParams } from '@/lib/use-home-params';

/** The URL state a preset writes: position, weights, floors and the minutes bar. */
export function presetParams(a: Archetype) {
  return {
    pos: a.position,
    weights: serialisePairs(a.weights.map((w) => ({ metric_id: w.metric_id, n: w.weight }))),
    min: serialisePairs(a.thresholds.map((t) => ({ metric_id: t.metric_id, n: t.min }))),
    profile: a.id,
    minMinutes: a.minMinutes,
    role: null,
    sort: null,
    dir: 'desc' as const,
    page: null,
  };
}

/**
 * "Start from a profile": the archetype presets as a row of choices. Choosing one writes the
 * position, weights and floors to the URL, where the criteria chips make every part editable, so a
 * preset is a starting point. The chosen profile is marked with a tick as well as its border.
 */
export function ProfileStrip() {
  const [params, setParams] = useHomeParams();
  const H = strings.home.profiles;
  return (
    <section aria-labelledby="profile-strip" className="space-y-2">
      <div>
        <h3 id="profile-strip" className="text-lg">
          {H.title}
        </h3>
        <p className="max-w-prose text-base text-chalk-2">{H.hint}</p>
      </div>
      <ul
        role="group"
        aria-label={H.group}
        className="-mx-1 flex gap-2 overflow-x-auto p-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:p-0 lg:grid-cols-4"
      >
        {ARCHETYPES.map((a) => {
          const chosen = params.profile === a.id;
          return (
            <li key={a.id} className="w-64 shrink-0 sm:w-auto">
              <button
                type="button"
                aria-pressed={chosen}
                onClick={() => void setParams(presetParams(a))}
                className={cn(
                  'flex h-full w-full flex-col items-start gap-1 rounded-board border-2 bg-slate p-3 text-left transition-colors duration-(--dur-1) hover:bg-slate-2',
                  chosen ? 'border-marker bg-slate-2' : 'border-line',
                )}
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="font-semibold text-chalk">{a.label}</span>
                  {chosen && <span aria-hidden="true">✓</span>}
                </span>
                <Badge className="whitespace-nowrap">{strings.positions[a.position]}</Badge>
                <span className="text-sm text-chalk-2">{a.description}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
