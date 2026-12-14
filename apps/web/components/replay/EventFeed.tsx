import type { ReplayFrame } from '@/lib/api';
import { eventLabel } from '@/lib/format';
import { strings } from '@/lib/strings';
import { EventIcon } from './EventIcon';
import { recentFrames, type FrameWithFocus } from './replay-model';

/**
 * The newest events first. Not a live region: at 20x a polite region would queue a sentence every
 * few hundred ms and bury every other announcement; the status line carries the state changes.
 */
export function EventFeed({
  frames,
  teamNames,
  focusActive,
  names,
}: {
  frames: readonly ReplayFrame[];
  teamNames: Record<'home' | 'away', string>;
  focusActive: boolean;
  names?: ReadonlyMap<number, string>;
}) {
  const recent = recentFrames(frames);
  return (
    <section aria-labelledby="feed-title" className="space-y-2">
      <h2 id="feed-title" className="text-lg">
        {strings.replay.feedTitle}
      </h2>
      <ol
        aria-label={strings.replay.feedLabel}
        data-testid="event-feed"
        className="space-y-1.5 text-base"
      >
        {recent.map((f) => {
          const goal = f.event.type === 'Shot' && f.event.outcome === 'Goal';
          return (
            <li
              key={f.idx}
              data-side={f.event.side}
              className={`num flex items-start gap-2 border-s-4 ps-2 ${f.event.side === 'home' ? 'border-magnet-red' : 'border-magnet-blue'} ${goal ? 'font-semibold text-chalk' : 'text-chalk'}`}
            >
              <EventIcon
                type={f.event.type}
                outcome={f.event.outcome}
                className="mt-0.5 size-4 shrink-0 text-chalk-2"
              />
              <span className="min-w-0 flex-1">
                {strings.replay.feedItem({
                  minute: f.minute,
                  second: f.second,
                  type: eventLabel(f.event.type),
                  outcome: f.event.outcome,
                  player:
                    (f.event.player_id !== null ? names?.get(f.event.player_id) : undefined) ??
                    f.event.player_name,
                  team: teamNames[f.event.side],
                })}
              </span>
              {focusActive && (f as FrameWithFocus).focus?.involved && (
                <span className="shrink-0 text-sm text-chalk-2">{strings.replay.involved}</span>
              )}
            </li>
          );
        })}
        {recent.length === 0 && <li className="text-chalk-2">{strings.replay.waiting}</li>}
      </ol>
    </section>
  );
}
