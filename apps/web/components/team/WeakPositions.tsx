'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Card } from '@scoutlens/shared';
import { RoleBadge } from '@/components/similar/RoleBadge';
import { cn } from '@/components/ui/cn';
import { PercentileBar } from '@/components/ui/PercentileBar';
import { searchHref } from '@/lib/team-params';
import { strings } from '@/lib/strings';
import { num, str } from './read';

interface Target {
  playerId: number;
  name: string;
  team: string;
  percentile: number;
  minutes: number;
  roleLabel: string | null;
  /** The player type that listed the player; null on the equal-average list. */
  type: string | null;
}

/** One player type of a position: its list, why it is empty, and the search that ranks by it. */
interface TargetType {
  id: string;
  label: string;
  players: Target[];
  emptyReason: string;
  query: string;
}

const objects = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? (value as Record<string, unknown>[]) : [];

/** Narrows a list of targets; a malformed entry is dropped, not rendered half-empty. */
function readTargets(value: unknown): Target[] {
  return objects(value).flatMap((t) => {
    const playerId = num(t.player_id);
    const percentile = num(t.weighted_percentile);
    const name = str(t.name);
    if (playerId === null || percentile === null || !name) return [];
    return [
      {
        playerId,
        name,
        team: str(t.team),
        percentile,
        minutes: num(t.minutes) ?? 0,
        roleLabel: typeof t.role_label === 'string' ? t.role_label : null,
        type: typeof t.type_label === 'string' ? t.type_label : null,
      },
    ];
  });
}

/** Narrows a row's `types`; the card sends each search in the URL's own `metric:number` form. */
function readTypes(row: Record<string, unknown>): TargetType[] {
  return objects(row.types).flatMap((t) => {
    const id = str(t.id);
    const label = str(t.label);
    if (!id || !label) return [];
    const search = (t.search ?? {}) as Record<string, unknown>;
    const query = new URLSearchParams(
      ['profile', 'weights', 'min', 'minMinutes'].flatMap((key) => {
        const value = str(search[key]) || String(num(search[key]) ?? '');
        return value ? [[key, value]] : [];
      }),
    ).toString();
    return [
      { id, label, players: readTargets(t.players), emptyReason: str(t.empty_reason), query },
    ];
  });
}

const STATUS_STYLE: Record<string, string> = {
  weak: 'border-danger/60 text-danger',
  typical: 'border-line text-chalk-2',
  strong: 'border-success/60 text-success',
};

const CHOICE =
  'inline-flex min-h-11 items-center gap-1.5 rounded-board border-2 bg-slate px-3 text-left transition-colors duration-(--dur-1) hover:bg-slate-2 sm:min-h-9';

interface SuggestionsProps {
  position: string;
  pos: string;
  comp: string;
  /** Whether the first list is the mix of types rather than the equal average. */
  byType: boolean;
  targets: Target[];
  types: TargetType[];
}

/**
 * A weak group's suggested targets. The first list is shown until a type is chosen; a chosen type
 * names itself, lists its own players and links to the search that ranks by it.
 */
function Suggestions({ position, pos, comp, byType, targets, types }: SuggestionsProps) {
  const T = strings.teams.weak;
  const [chosen, setChosen] = useState<string | null>(null);
  const type = types.find((t) => t.id === chosen);
  const players = type ? type.players : targets;
  const choices = [{ id: null, label: byType ? T.mix : T.allRound }, ...types];
  return (
    <div className="space-y-1 pl-1 text-sm" data-testid="position-targets">
      <p className="font-medium text-chalk">{T.targetsTitle}</p>
      {types.length > 0 && (
        <div role="group" aria-label={T.pickerAria(position)} className="flex flex-wrap gap-2 py-1">
          {choices.map((c) => {
            const on = c.id === (type?.id ?? null);
            return (
              <button
                key={c.id ?? 'first'}
                type="button"
                aria-pressed={on}
                onClick={() => setChosen(c.id)}
                className={cn(CHOICE, on ? 'border-marker bg-slate-2 text-chalk' : 'border-line')}
              >
                {c.label}
                {on && <span aria-hidden="true">✓</span>}
              </button>
            );
          })}
        </div>
      )}
      {type && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold text-chalk">{type.label}</span>
          <Link
            href={`${searchHref({ pos, comp })}&${type.query}`}
            className="text-marker hover:underline"
          >
            {T.typeSearch(type.label)}
          </Link>
        </p>
      )}
      {players.length > 0 ? (
        <>
          <ul className="space-y-1">
            {players.map((t) => (
              <li key={t.playerId} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Link
                  href={`/players/${t.playerId}?comp=${encodeURIComponent(comp)}`}
                  className="text-marker hover:underline"
                >
                  {t.name}
                </Link>
                {t.team && <span className="text-chalk-2">{t.team}</span>}
                {t.roleLabel && <RoleBadge label={t.roleLabel} />}
                {!type && t.type && <span className="text-chalk">{T.playerType(t.type)}</span>}
                <span className="tabular-nums text-chalk-2">
                  {t.type
                    ? T.typeMeta(t.percentile, t.minutes)
                    : T.targetMeta(t.percentile, t.minutes)}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-chalk-2">{type ? T.typeNote : byType ? T.mixNote : T.targetsNote}</p>
        </>
      ) : (
        <p className="text-chalk-2">{type ? type.emptyReason : T.noTargets}</p>
      )}
    </div>
  );
}

/**
 * Position groups ranked weakest first. Each row states its status in words and links to the
 * player search pre-filtered to that group (PLAN section 8, row 4.5): the point of finding a weak
 * group is to look for players who would fix it.
 */
export function WeakPositions({ card, comp }: { card: Card; comp: string }) {
  const T = strings.teams.weak;
  const byType = card.meta?.target_rule === 'by_type';
  return (
    <div className="space-y-3">
      <div className="space-y-1 text-sm text-chalk-2" data-testid="weak-explain">
        <p>{T.explain}</p>
        <p>{T.statusKey}</p>
      </div>
      <ul data-testid="weak-positions" className="space-y-3">
        {card.rows.map((r, i) => {
          const percentile = num(r.weighted_percentile);
          const label = str(r.label, str(r.position_group));
          const status = str(r.status, 'typical');
          const search =
            r.search && typeof r.search === 'object' ? (r.search as Record<string, unknown>) : null;
          const pos = str(search?.pos, str(r.position_group));
          const targets = readTargets(r.targets);
          const types = readTypes(r);
          return (
            <li key={`${pos}-${i}`} className="space-y-1">
              <PercentileBar
                label={label}
                percentile={percentile}
                tone={status === 'weak' ? 'weak' : 'normal'}
                display={
                  percentile === null
                    ? undefined
                    : `${T.percentile(percentile)} · ${T.minutes(num(r.minutes) ?? 0)}`
                }
              />
              <div className="flex flex-wrap items-center gap-2 pl-1 text-sm">
                <span
                  className={`rounded border px-1.5 py-0.5 ${STATUS_STYLE[status] ?? STATUS_STYLE['typical']}`}
                >
                  {T.status[status as keyof typeof T.status] ?? status}
                </span>
                {r.outlier === true && <span className="text-chalk-2">{T.outlier}</span>}
                {pos && (
                  <Link
                    href={searchHref({ pos, comp })}
                    aria-label={T.findAria(label)}
                    className="ml-auto text-marker hover:underline"
                  >
                    {T.find(label)}
                  </Link>
                )}
              </div>
              {(targets.length > 0 || types.length > 0) && (
                <Suggestions
                  position={label}
                  pos={pos}
                  comp={comp}
                  byType={byType}
                  targets={targets}
                  types={types}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
