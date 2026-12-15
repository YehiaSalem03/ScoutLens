import Link from 'next/link';
import type { ReplayFrame } from '@/lib/api';
import { eventLabel } from '@/lib/format';
import { strings } from '@/lib/strings';
import { EventIcon } from './EventIcon';
import { playerHref } from './follow-model';
import { recentFrames } from './replay-model';
import { ReplayAsk } from './ReplayAsk';

/**
 * The newest events first. Not a live region: at 20x a polite region would queue a sentence every
 * few hundred ms and bury every other announcement; the status line carries the state changes.
 */
export function EventFeed({
  frames,
  teamNames,
  names,
  comp,
}: {
  frames: readonly ReplayFrame[];
  teamNames: Record<'home' | 'away', string>;
  names?: ReadonlyMap<number, string>;
  /** Competition-season of the match: player names link to their profile in it. */
  comp: string;
}) {
  const recent = recentFrames(frames);
  return (
    <section aria-labelledby="feed-title" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id="feed-title" className="text-lg">
          {strings.replay.feedTitle}
        </h2>
        <ReplayAsk cardId="replay_feed" title={strings.replay.feedTitle} />
      </div>
      <ol
        aria-label={strings.replay.feedLabel}
        data-testid="event-feed"
        className="space-y-1.5 text-base"
      >
        {recent.map((f) => {
          const playerId = f.event.player_id;
          const player =
            (playerId !== null ? names?.get(playerId) : undefined) ?? f.event.player_name;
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
                {strings.replay.feedLead({
                  minute: f.minute,
                  second: f.second,
                  type: eventLabel(f.event.type),
                  team: teamNames[f.event.side],
                })}
                {player && (
                  <>
                    {', '}
                    {playerId !== null ? (
                      <Link
                        href={playerHref(playerId, comp)}
                        className="underline decoration-chalk-2 decoration-dotted underline-offset-2 hover:decoration-solid"
                      >
                        {player}
                      </Link>
                    ) : (
                      player
                    )}
                  </>
                )}
                {strings.replay.feedTail(f.event.outcome)}
              </span>
            </li>
          );
        })}
        {recent.length === 0 && <li className="text-chalk-2">{strings.replay.waiting}</li>}
      </ol>
    </section>
  );
}
