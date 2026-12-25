'use client';

import { parseAsInteger, useQueryState } from 'nuqs';
import { useRef, useState } from 'react';
import { formatClock } from '@/components/replay/replay-model';
import { cn } from '@/components/ui/cn';
import type { MatchMoments, Moment } from '@/lib/api';
import { strings } from '@/lib/strings';
import { SIDE_COLOR } from './MomentPitch';
import { MomentStory } from './MomentStory';
import {
  FILTERS,
  filterMoments,
  momentLabel,
  pickMoment,
  type MomentFilter,
} from './moments-model';

const M = strings.replay.moments;

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <section
      aria-labelledby="moments-title"
      data-testid="key-moments"
      className="space-y-3 rounded-board border border-line bg-slate p-4"
    >
      <h2 id="moments-title" className="text-lg">
        {M.title}
      </h2>
      {children}
    </section>
  );
}

function Row({
  moment,
  teamName,
  selected,
  onSelect,
}: {
  moment: Moment;
  teamName: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'flex w-full gap-3 rounded-ctl border px-2.5 py-1.5 text-left transition-colors duration-(--dur-1)',
        selected ? 'border-chalk bg-slate-2' : 'border-line hover:bg-slate-2',
      )}
    >
      <span className="num w-12 shrink-0 text-chalk-2">
        {formatClock(moment.minute, moment.second)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="min-w-0 font-medium">{moment.player?.name ?? teamName}</span>
          {moment.goal && (
            <span
              className="shrink-0 border-b-2 text-sm font-bold"
              style={{ borderColor: 'var(--handle, var(--magnet-yellow))' }}
            >
              {moment.own_goal ? M.ownGoal : M.goal}
            </span>
          )}
        </span>
        <span className="block text-sm text-chalk-2">{momentLabel(moment)}</span>
        <span className="flex items-center gap-1.5 text-sm text-chalk-2">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full"
            style={{ background: SIDE_COLOR[moment.side] }}
          />
          <span className="truncate">{moment.own_goal ? M.forTeam(teamName) : teamName}</span>
        </span>
      </span>
    </button>
  );
}

/**
 * The key moments of a match: filters, the list and the chosen moment's story. The chosen moment is
 * `?moment=`, so a moment can be linked; everything is already on the page, so choosing one costs
 * no request and opens no replay stream.
 */
export function KeyMoments({
  data,
  teamNames,
  comp,
}: {
  /** Null when the moments could not be loaded. */
  data: MatchMoments | null;
  teamNames: Record<Moment['side'], string>;
  comp: string;
}) {
  const [linked, setLinked] = useQueryState('moment', parseAsInteger);
  const [filter, setFilter] = useState<MomentFilter>('all');
  const story = useRef<HTMLDivElement>(null);
  const moments = data?.moments ?? [];
  const selected = pickMoment(moments, linked);
  if (!selected)
    return (
      <Frame>
        <p className="text-base text-chalk-2">{data ? M.empty : M.unavailable}</p>
      </Frame>
    );

  const shown = filterMoments(moments, filter);
  const choose = (id: number) => {
    void setLinked(id);
    // Below lg the story sits under the list: bring it up when the choice would change it unseen.
    const el = story.current;
    if (el && el.getBoundingClientRect().top > window.innerHeight * 0.75)
      el.scrollIntoView({ block: 'start' });
  };
  return (
    <Frame>
      <div role="group" aria-label={M.filtersLabel} className="flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const count = filterMoments(moments, f).length;
          if (count === 0) return null;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={f === filter}
              onClick={() => {
                setFilter(f);
                const next = filterMoments(moments, f);
                if (!next.some((m) => m.id === selected.id)) void setLinked(next[0]!.id);
              }}
              className={cn(
                'rounded-token border px-3 py-1 text-base font-medium transition-colors duration-(--dur-1)',
                f === filter
                  ? 'border-chalk bg-chalk text-board'
                  : 'border-line-strong text-chalk hover:bg-slate-2',
              )}
            >
              {M.filters[f]} <span className="num">{count}</span>
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <ol
          aria-label={M.listLabel}
          className="max-h-72 space-y-1 self-start overflow-y-auto p-1 lg:max-h-[48rem]"
        >
          {shown.map((m) => (
            <li key={m.id}>
              <Row
                moment={m}
                teamName={teamNames[m.side]}
                selected={m.id === selected.id}
                onSelect={() => choose(m.id)}
              />
            </li>
          ))}
        </ol>
        <div ref={story} className="min-w-0 scroll-mt-20">
          <MomentStory key={selected.id} moment={selected} teamNames={teamNames} comp={comp} />
        </div>
      </div>
    </Frame>
  );
}
