'use client';

/** The followed players and the rows of the player table, up to the cursor. */
import { parseAsArrayOf, parseAsInteger, useQueryState } from 'nuqs';
import { useCallback, useMemo } from 'react';
import type { MatchDetail, MatchStats, ReplayFrame } from '@/lib/api';
import { finalRows, liveRows, sanitiseFollow } from './follow-model';

export function useFollowedRows({
  match,
  stats,
  frames: view,
  atFullTime,
}: {
  match: MatchDetail;
  stats: MatchStats | null;
  frames: ReplayFrame[];
  /** The replay has ended and the cursor is at its live edge. */
  atFullTime: boolean;
}) {
  // Followed players are kept in `?follow=` (a comma list); the figures are counted from the frames.
  const [followParam, setFollowParam] = useQueryState('follow', parseAsArrayOf(parseAsInteger));
  const inMatch = useMemo(
    () => new Set([...match.lineups.home, ...match.lineups.away].map((p) => p.player_id)),
    [match],
  );
  const followed = useMemo(() => sanitiseFollow(followParam, inMatch), [followParam, inMatch]);
  const setFollowed = useCallback(
    (ids: number[]) => void setFollowParam(ids.length === 0 ? null : ids),
    [setFollowParam],
  );
  const toggleFollow = useCallback(
    (id: number) =>
      setFollowed(followed.includes(id) ? followed.filter((x) => x !== id) : [...followed, id]),
    [followed, setFollowed],
  );
  // Rows follow the cursor: scrubbing back rewinds the table and the cards with the other panels.
  // At the live edge after full time they are the API's final figures.
  const clockMinute = view.at(-1)?.minute ?? 0;
  const rows = useMemo(
    () =>
      atFullTime && stats !== null && stats.players.length > 0
        ? finalRows(match, stats.players)
        : liveRows(match, view, clockMinute),
    [atFullTime, stats, match, view, clockMinute],
  );
  // Followed cards are always live counts so that they have the same shape before and after full time.
  const followedRows = useMemo(() => {
    const live = liveRows(match, view, clockMinute);
    return followed.flatMap((id) => live.filter((r) => r.playerId === id));
  }, [followed, match, view, clockMinute]);

  return { followed, setFollowed, toggleFollow, rows, followedRows };
}
