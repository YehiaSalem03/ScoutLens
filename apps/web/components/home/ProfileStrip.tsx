'use client';

import { ARCHETYPES, POSITION_GROUPS, type Archetype } from '@scoutlens/shared';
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

const BY_POSITION = POSITION_GROUPS.map((position) => ({
  position,
  types: ARCHETYPES.filter((a) => a.position === position),
})).filter((g) => g.types.length > 0);

/**
 * "Start from a type": the archetype presets, grouped by position. With no position chosen they are
 * short name buttons, one sideways row per position on a phone; once a position is chosen only its types
 * show, each with its description. Choosing one writes the position, weights and floors to the URL,
 * where the criteria chips make every part editable, so a type is a starting point. The chosen type
 * is marked with a tick as well as its border. Both layouts keep the same elements and keys, so the
 * button that was pressed keeps keyboard focus when the other groups leave.
 */
export function ProfileStrip() {
  const [params, setParams] = useHomeParams();
  const H = strings.home.profiles;
  const one = params.pos !== null;
  const groups = one ? BY_POSITION.filter((g) => g.position === params.pos) : BY_POSITION;
  return (
    <section aria-labelledby="profile-strip" className="space-y-2">
      <div>
        <h3 id="profile-strip" className="text-lg">
          {H.title}
        </h3>
        <p className="max-w-prose text-base text-chalk-2">{H.hint}</p>
      </div>
      <div
        role="group"
        aria-label={H.group}
        className={cn('grid gap-3', !one && 'sm:grid-cols-2 lg:grid-cols-5')}
      >
        {groups.map(({ position, types }) => (
          <div key={position} className="min-w-0 space-y-1">
            <h4 id={`types-${position}`} className="text-sm font-medium text-chalk-2">
              {strings.positions[position]}
            </h4>
            <ul
              aria-labelledby={`types-${position}`}
              className={cn(
                '-mx-1 flex gap-2 overflow-x-auto p-1 sm:mx-0 sm:overflow-visible sm:p-0',
                one ? 'sm:grid sm:grid-cols-2 lg:grid-cols-4' : 'sm:flex-wrap lg:flex-col',
              )}
            >
              {types.map((a) => {
                const chosen = params.profile === a.id;
                return (
                  <li key={a.id} className={cn('shrink-0', one ? 'w-64 sm:w-auto' : 'sm:shrink')}>
                    <button
                      type="button"
                      aria-pressed={chosen}
                      onClick={() => void setParams(presetParams(a))}
                      className={cn(
                        'flex h-full min-h-11 w-full flex-col items-start justify-center gap-1 rounded-board border-2 bg-slate text-left transition-colors duration-(--dur-1) hover:bg-slate-2',
                        one ? 'p-3' : 'px-3 py-1.5',
                        chosen ? 'border-marker bg-slate-2' : 'border-line',
                      )}
                    >
                      <span className="flex w-full items-center justify-between gap-2">
                        <span className="font-semibold text-chalk">{a.label}</span>
                        {chosen && <span aria-hidden="true">✓</span>}
                      </span>
                      {one && <span className="text-sm text-chalk-2">{a.description}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {one && (
        <p className="text-sm text-chalk-2">{groups.length > 0 ? H.onePosition : H.noTypes}</p>
      )}
    </section>
  );
}
