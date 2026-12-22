'use client';

import Link from 'next/link';
import { X } from 'lucide-react';
import { Select } from '@/components/ui/Input';
import type { MatchDetail } from '@/lib/api';
import { displayName } from '@/lib/format';
import { strings } from '@/lib/strings';
import { MAX_FOLLOW, playerHref, type PlayerRow } from './follow-model';
import { TermLabel } from '@/components/ui/Term';
import { ReplayAsk } from './ReplayAsk';

const F = strings.replay.follow;

const fixed = (v: number | null, digits = 2): string => (v === null ? F.na : v.toFixed(digits));

/** One followed player: name, team and the figures counted so far. */
function FollowCard({
  row,
  comp,
  onRemove,
}: {
  row: PlayerRow;
  comp: string;
  onRemove: () => void;
}) {
  const cells: [string, string][] = [
    [F.stats.events, row.events === null ? F.na : String(row.events)],
    [F.stats.touches, String(row.touches)],
    [
      F.stats.passes,
      F.passesValue(Math.round(((row.passPct ?? 0) / 100) * row.passes), row.passes),
    ],
    [F.stats.shots, String(row.shots)],
    [F.stats.goals, String(row.goals)],
    [F.stats.xg, fixed(row.xg)],
    [F.stats.xa, fixed(row.xa)],
    [F.stats.xt, fixed(row.xt, 3)],
    [F.stats.aerials, F.aerialsValue(row.aerialsWon, row.aerialsLost)],
    [F.stats.counterpressures, String(row.counterpressures)],
    [F.stats.rating, fixed(row.rating, 1)],
  ];
  return (
    <li
      data-testid="follow-card"
      aria-label={F.cardLabel(row.name)}
      className="space-y-2 rounded-board border border-line bg-slate-2 p-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            href={playerHref(row.playerId, comp)}
            className="text-base font-semibold text-chalk underline-offset-2 hover:underline"
          >
            {row.name}
          </Link>
          <p className="flex items-center gap-2 text-sm text-chalk-2">
            <span
              aria-hidden="true"
              className={`size-2.5 rounded-token ${row.side === 'home' ? 'bg-magnet-red' : 'bg-magnet-blue'}`}
            />
            {row.teamName}
          </p>
        </div>
        <button
          type="button"
          onClick={onRemove}
          aria-label={F.remove(row.name)}
          className="rounded-token p-1 text-chalk-2 hover:bg-slate hover:text-chalk"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      {row.minutes === 0 ? <p className="text-sm text-chalk-2">{F.notOnPitch}</p> : null}
      <dl className="num grid grid-cols-3 gap-x-3 gap-y-1.5 text-sm tabular-nums">
        {cells.map(([label, value]) => (
          <div key={label}>
            <dt className="text-chalk-2">
              <TermLabel label={label} />
            </dt>
            <dd className="text-base">{value}</dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

/**
 * Follow up to 5 players of the match. The selection lives in the URL (`?follow=`) and every
 * figure is counted from the frames in the browser, so it is right when paused or at full time.
 * A native select is the combobox: it is keyboard- and screen-reader-complete, and picking an
 * option adds a chip and a card.
 */
export function FollowPanel({
  lineups,
  teamNames,
  rows,
  followed,
  onChange,
  comp,
}: {
  lineups: MatchDetail['lineups'];
  teamNames: Record<'home' | 'away', string>;
  /** Figures of the followed players, in the order they were added. */
  rows: readonly PlayerRow[];
  followed: readonly number[];
  onChange: (ids: number[]) => void;
  comp: string;
}) {
  const full = followed.length >= MAX_FOLLOW;
  return (
    <section aria-labelledby="follow-title" className="space-y-3" data-testid="follow-panel">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h2 id="follow-title" className="text-lg">
            {F.title}
          </h2>
          <ReplayAsk cardId="replay_follow" title={F.title} />
        </div>
        <p className="max-w-prose text-sm text-chalk-2">{F.intro}</p>
      </div>
      <label className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-chalk-2">{F.selectLabel}</span>
        <Select
          value=""
          disabled={full}
          onChange={(e) => {
            const id = Number(e.target.value);
            if (Number.isInteger(id) && id > 0 && !followed.includes(id))
              onChange([...followed, id].slice(0, MAX_FOLLOW));
          }}
          className="max-w-56"
        >
          <option value="">{F.selectPlaceholder}</option>
          {(['home', 'away'] as const).map((side) => (
            <optgroup key={side} label={teamNames[side]}>
              {lineups[side]
                .filter((p) => !followed.includes(p.player_id))
                .map((p) => (
                  <option key={p.player_id} value={p.player_id}>
                    {displayName(p)}
                  </option>
                ))}
            </optgroup>
          ))}
        </Select>
      </label>
      {full && <p className="text-sm text-chalk-2">{F.limit(MAX_FOLLOW)}</p>}
      {rows.length === 0 ? (
        <p className="text-sm text-chalk-2">{F.none}</p>
      ) : (
        <ul aria-label={F.chipsLabel} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((row) => (
            <FollowCard
              key={row.playerId}
              row={row}
              comp={comp}
              onRemove={() => onChange(followed.filter((id) => id !== row.playerId))}
            />
          ))}
        </ul>
      )}
      <p className="text-sm text-chalk-2">{F.ratingNote}</p>
    </section>
  );
}
