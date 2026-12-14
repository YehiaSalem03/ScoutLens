import Link from 'next/link';
import type { Card } from '@scoutlens/shared';
import { RoleBadge } from '@/components/similar/RoleBadge';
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
}

/** Narrows a row's `targets`; a malformed entry is dropped, not rendered half-empty. */
function readTargets(row: Record<string, unknown>): Target[] {
  const raw = Array.isArray(row.targets) ? (row.targets as Record<string, unknown>[]) : [];
  return raw.flatMap((t) => {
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
      },
    ];
  });
}

const STATUS_STYLE: Record<string, string> = {
  weak: 'border-negative/60 text-negative',
  typical: 'border-line text-ink-muted',
  strong: 'border-positive/60 text-positive',
};

/**
 * Position groups ranked weakest first. Each row states its status in words and links to the
 * player search pre-filtered to that group (PLAN section 8, row 4.5): the point of finding a weak
 * group is to look for players who would fix it.
 */
export function WeakPositions({ card, comp }: { card: Card; comp: string }) {
  const T = strings.teams.weak;
  return (
    <ul data-testid="weak-positions" className="space-y-3">
      {card.rows.map((r, i) => {
        const percentile = num(r.weighted_percentile);
        const label = str(r.label, str(r.position_group));
        const status = str(r.status, 'typical');
        const search =
          r.search && typeof r.search === 'object' ? (r.search as Record<string, unknown>) : null;
        const pos = str(search?.pos, str(r.position_group));
        const targets = readTargets(r);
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
            <div className="flex flex-wrap items-center gap-2 pl-1 text-xs">
              <span
                className={`rounded border px-1.5 py-0.5 ${STATUS_STYLE[status] ?? STATUS_STYLE['typical']}`}
              >
                {T.status[status as keyof typeof T.status] ?? status}
              </span>
              {r.outlier === true && <span className="text-ink-muted">{T.outlier}</span>}
              {pos && (
                <Link
                  href={searchHref({ pos, comp })}
                  aria-label={T.findAria(label)}
                  className="ml-auto text-brand-500 hover:underline"
                >
                  {T.find(label)}
                </Link>
              )}
            </div>
            {targets.length > 0 && (
              <div className="pl-1 text-xs" data-testid="position-targets">
                <p className="font-medium text-ink">{T.targetsTitle}</p>
                <ul className="mt-1 space-y-1">
                  {targets.map((t) => (
                    <li key={t.playerId} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Link
                        href={`/players/${t.playerId}?comp=${encodeURIComponent(comp)}`}
                        className="text-brand-500 hover:underline"
                      >
                        {t.name}
                      </Link>
                      {t.team && <span className="text-ink-muted">{t.team}</span>}
                      {t.roleLabel && <RoleBadge label={t.roleLabel} />}
                      <span className="tabular-nums text-ink-muted">
                        {T.targetMeta(t.percentile, t.minutes)}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-ink-muted">{T.targetsNote}</p>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
