import type { ReplayFrame } from '@/lib/api';
import { eventLabel } from '@/lib/format';
import { strings } from '@/lib/strings';
import { recentFrames } from './replay-model';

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
      <h2 id="feed-title" className="text-sm font-semibold">
        {strings.replay.feedTitle}
      </h2>
      <ol
        aria-label={strings.replay.feedLabel}
        data-testid="event-feed"
        className="space-y-1 text-sm"
      >
        {recent.map((f) => (
          <li key={f.idx} className="flex gap-2 tabular-nums">
            <span>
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
            {focusActive && f.focus?.involved && (
              <span className="text-xs text-brand-500">{strings.replay.involved}</span>
            )}
          </li>
        ))}
        {recent.length === 0 && <li className="text-ink-muted">{strings.replay.waiting}</li>}
      </ol>
    </section>
  );
}
