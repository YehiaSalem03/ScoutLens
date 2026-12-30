'use client';

/**
 * The fan's own club: a pick among the league's 20 turns over that club's season. The card is asked
 * for only then, and what the data cannot say is left off it.
 */
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { quicknessWords } from '@/lib/charts/standing';
import type { ClubCard } from '@/lib/demo/club';
import { FIRST_SEED, playSeasons, type PackedSeason } from '@/lib/demo/seasons';
import { demoStrings as S } from '@/lib/strings-demo';

const C = S.club;

function Turned({
  card,
  titles,
  onWatch,
}: {
  card: ClubCard;
  titles: number;
  onWatch: (href: string) => void;
}) {
  const { scorer, best, quickest, goal } = card;
  const lines: (readonly [string, string])[] = [];
  if (scorer) lines.push([C.scorer, C.goals(scorer.name, scorer.goals)]);
  if (best) lines.push([C.best(best.pool), C.ranked(best.name, best.rank, best.pool)]);
  if (quickest) {
    const { name, percentile, pool } = quickest;
    lines.push([
      C.quickest,
      C.standing(name, quicknessWords(percentile, Number.parseInt(pool, 10), pool)),
    ]);
  }
  if (goal) lines.push([C.hardest, C.goal(goal.scorer, goal.opponent, Math.round(goal.xg * 100))]);
  return (
    <div
      data-testid="club-card"
      className="demo-turn space-y-2 rounded-board border-2 border-line-strong bg-slate-2 p-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="type-display text-2xl text-chalk">{card.name}</h3>
        <p className="num text-base text-chalk">{C.place(card.place, card.points)}</p>
      </div>
      <p className="type-display text-base text-chalk">{C.titles(titles)}</p>
      <p className="text-sm text-chalk-2">{C.over(card.over, card.overRank, card.of)}</p>
      <dl className="grid gap-x-4 text-sm sm:grid-cols-[13rem_minmax(0,1fr)]">
        {lines.map(([label, text]) => (
          <div key={label} className="contents">
            <dt className="text-chalk-2">{label}</dt>
            <dd className="text-chalk max-sm:mb-1">{text}</dd>
          </div>
        ))}
      </dl>
      {goal?.href && (
        <Button size="sm" className="min-h-11" onClick={() => onWatch(goal.href!)}>
          {C.watch}
        </Button>
      )}
    </div>
  );
}

export function ClubPanel({
  seasons,
  picked,
  onPick,
  onSkip,
  onWatch,
}: {
  seasons: PackedSeason;
  picked: number | undefined;
  onPick: (teamId: number | undefined) => void;
  onSkip: () => void;
  onWatch: (href: string) => void;
}) {
  const clubs = useMemo(
    () =>
      seasons.ids
        .map((id, i) => ({ id, name: seasons.names[i]! }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [seasons],
  );
  // The same thousand seasons as the stop before, so the two cannot disagree.
  const played = useMemo(() => playSeasons(seasons, FIRST_SEED).clubs, [seasons]);
  const [asked, setAsked] = useState<{ id: number; card: ClubCard | null }>();
  useEffect(() => {
    if (picked === undefined) return;
    const stop = new AbortController();
    void fetch(`/demo/club?id=${picked}`, { signal: stop.signal })
      .then((response) => (response.ok ? (response.json() as Promise<ClubCard>) : null))
      .catch(() => null)
      .then((card) => {
        if (!stop.signal.aborted) setAsked({ id: picked, card });
      });
    return () => stop.abort();
  }, [picked]);

  if (picked !== undefined) {
    const answer = asked?.id === picked ? asked : undefined;
    return (
      <div className="space-y-2">
        <div role="status">
          {!answer && <p className="text-base text-chalk-2">{C.loading}</p>}
          {answer && !answer.card && <p className="text-base text-chalk">{C.failed}</p>}
        </div>
        {answer?.card && (
          <Turned
            card={answer.card}
            titles={played.find((c) => c.teamId === picked)?.titles ?? 0}
            onWatch={onWatch}
          />
        )}
        <Button size="sm" className="min-h-11" onClick={() => onPick(undefined)}>
          {C.another}
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {/* Twenty names do not fit a phone. */}
      <label className="block space-y-1 sm:hidden">
        <span className="text-sm text-chalk-2">{C.group}</span>
        <select
          data-answer
          data-club-select
          defaultValue=""
          onChange={(e) => e.target.value && onPick(Number(e.target.value))}
          className="min-h-11 w-full rounded-ctl border-2 border-(--handle) bg-slate-2 px-3 text-base text-chalk"
        >
          <option value="" disabled>
            {C.group}
          </option>
          {clubs.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <div role="group" aria-label={C.group} className="grid grid-cols-5 gap-2 max-sm:hidden">
        {clubs.map((c, i) => (
          <button
            key={c.id}
            type="button"
            data-club={c.id}
            {...(i === 0 ? { 'data-answer': true } : {})}
            onClick={() => onPick(c.id)}
            className={cn(
              'min-h-12 rounded-ctl border-2 border-line-strong bg-slate-2 px-2 py-1 text-sm font-semibold text-chalk',
              'hover:border-(--handle) hover:bg-slate',
            )}
          >
            {c.name}
          </button>
        ))}
      </div>
      <Button size="sm" data-skip className="min-h-11" onClick={onSkip}>
        {C.none}
      </Button>
    </div>
  );
}
