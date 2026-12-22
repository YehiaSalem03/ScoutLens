'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Tooltip } from '@/components/ui/Tooltip';
import { strings } from '@/lib/strings';
import { MAX_FOLLOW, playerHref, type PlayerRow } from './follow-model';
import { formatMinutes } from './replay-model';
import { ReplayAsk } from './ReplayAsk';

const P = strings.replay.players;

/** A rating part with its sign, so a deduction never reads as an addition. */
const signedPart = (part: { label: string; value: number }): string =>
  part.label === 'Starting point'
    ? part.value.toFixed(2)
    : `${part.value >= 0 ? '+' : '-'}${Math.abs(part.value).toFixed(2)}`;

const fixed = (v: number | null, digits = 2): string => (v === null ? '–' : v.toFixed(digits));

/** The rating, with the parts it was built from in a tooltip a keyboard can reach. */
function RatingCell({ row }: { row: PlayerRow }) {
  if (row.rating === null) {
    return (
      <span title={P.ratingNone} aria-label={P.ratingNone}>
        –
      </span>
    );
  }
  const text = row.rating.toFixed(1);
  return (
    <Tooltip
      side="left"
      content={
        <div className="space-y-1">
          <p className="font-semibold">{P.ratingHow}</p>
          <ul className="num space-y-0.5">
            {row.ratingParts.map((part) => (
              <li key={part.label} className="flex justify-between gap-3">
                <span>{part.label}</span>
                <span>{signedPart(part)}</span>
              </li>
            ))}
          </ul>
        </div>
      }
    >
      <button
        type="button"
        aria-label={P.ratingTitle(row.name, text)}
        className="num cursor-help rounded-ctl px-1 font-semibold underline decoration-chalk-2 decoration-dotted underline-offset-4"
      >
        {text}
      </button>
    </Tooltip>
  );
}

/**
 * Both teams' players in one sortable table. Names link to profiles, "Follow" toggles a player
 * into the followed set, and the rating's tooltip shows how it was built. Rows are the live
 * counts until full time and the API's final figures after (`rows[].final`).
 */
export function PlayerStatsPanel({
  rows,
  followed,
  onToggle,
  comp,
  clock,
}: {
  rows: readonly PlayerRow[];
  followed: readonly number[];
  onToggle: (id: number) => void;
  comp: string;
  clock: string;
}) {
  const final = rows.length > 0 && rows.every((r) => r.final);
  const full = followed.length >= MAX_FOLLOW;
  const columns = useMemo<Column<PlayerRow>[]>(() => {
    const num = (
      key: string,
      header: string,
      value: (r: PlayerRow) => number | null,
      cell: (r: PlayerRow) => string,
      term?: string,
    ): Column<PlayerRow> => ({
      key,
      header,
      ...(term ? { term } : {}),
      align: 'right',
      sortValue: value,
      cell,
      className: 'num tabular-nums',
    });
    return [
      {
        key: 'player',
        header: P.cols.player,
        sortValue: (r) => r.name,
        cell: (r) => (
          <Link
            href={playerHref(r.playerId, comp)}
            className="font-medium text-chalk underline-offset-2 hover:underline"
          >
            {r.name}
          </Link>
        ),
      },
      {
        key: 'team',
        header: P.cols.team,
        sortValue: (r) => r.teamName,
        cell: (r) => (
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <span
              aria-hidden="true"
              className={`size-2.5 shrink-0 rounded-token ${r.side === 'home' ? 'bg-magnet-red' : 'bg-magnet-blue'}`}
            />
            {r.teamName}
          </span>
        ),
      },
      {
        key: 'rating',
        header: P.cols.rating,
        align: 'right' as const,
        sortValue: (r) => r.rating,
        cell: (r) => <RatingCell row={r} />,
      },
      num(
        'minutes',
        P.cols.minutes,
        (r) => r.minutes,
        (r) => formatMinutes(r.minutes),
      ),
      num(
        'goals',
        P.cols.goals,
        (r) => r.goals,
        (r) => String(r.goals),
      ),
      num(
        'assists',
        P.cols.assists,
        (r) => r.assists,
        (r) => String(r.assists),
      ),
      num(
        'shots',
        P.cols.shots,
        (r) => r.shots,
        (r) => String(r.shots),
      ),
      num(
        'xg',
        P.cols.xg,
        (r) => r.xg,
        (r) => fixed(r.xg),
        'xg',
      ),
      num(
        'xa',
        P.cols.xa,
        (r) => r.xa,
        (r) => fixed(r.xa),
        'xa',
      ),
      num(
        'passes',
        P.cols.passes,
        (r) => r.passes,
        (r) => String(r.passes),
      ),
      num(
        'passPct',
        P.cols.passPct,
        (r) => r.passPct,
        (r) => (r.passPct === null ? '–' : `${Math.round(r.passPct)}%`),
        'pass_completion_pct',
      ),
      num(
        'touches',
        P.cols.touches,
        (r) => r.touches,
        (r) => String(r.touches),
      ),
      num(
        'defensive',
        P.cols.defensive,
        (r) => r.tacklesInterceptions,
        (r) => String(r.tacklesInterceptions),
      ),
      num(
        'aerials',
        P.cols.aerials,
        (r) => r.aerialsWon,
        (r) => P.aerialsValue(r.aerialsWon, r.aerialsLost),
      ),
      num(
        'counterpressures',
        P.cols.counterpressures,
        (r) => r.counterpressures,
        (r) => String(r.counterpressures),
      ),
      num(
        'xt',
        P.cols.xt,
        (r) => r.xt,
        (r) => fixed(r.xt),
        'xt',
      ),
      ...(final
        ? [
            num(
              'cards',
              P.cols.cards,
              (r) => (r.yellow ?? 0) + (r.red ?? 0) * 2,
              (r) => P.cards(r.yellow ?? 0, r.red ?? 0),
            ),
          ]
        : []),
      {
        key: 'follow',
        header: P.followHeader,
        align: 'right' as const,
        cell: (r) => {
          const on = followed.includes(r.playerId);
          return (
            <button
              type="button"
              aria-pressed={on}
              aria-label={on ? P.following(r.name) : P.follow(r.name)}
              disabled={!on && full}
              title={!on && full ? P.followFull(MAX_FOLLOW) : undefined}
              onClick={() => onToggle(r.playerId)}
              className={`rounded-ctl border px-2 py-0.5 text-sm ${on ? 'border-line-strong bg-slate-2 font-semibold' : 'border-line'} disabled:opacity-50`}
            >
              {on ? P.followingShort : P.followShort}
            </button>
          );
        },
      },
    ];
  }, [comp, final, followed, full, onToggle]);

  return (
    <section aria-labelledby="players-title" className="space-y-2" data-testid="player-stats">
      <div className="flex items-center justify-between gap-2">
        <h2 id="players-title" className="text-lg">
          {P.title}
        </h2>
        <ReplayAsk cardId="replay_players" title={P.title} />
      </div>
      <p className="text-sm text-chalk-2">{final ? P.finalNote : P.liveNote(clock)}</p>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.playerId}
        caption={P.caption}
        defaultSort={{ key: 'rating', dir: 'desc' }}
        maxHeightClass="max-h-96"
        rowTestId="player-stats-row"
      />
    </section>
  );
}
