/**
 * Role summaries: who is in each role of a competition-season and what a typical member does.
 *
 * Design position: roles are assigned by the pipeline (player_season.role_id / role_label from
 * the exported centroids), never here. The "centroid profile" is the members' mean z in the
 * requested competition-season, which is what a scout sees in the list; it can differ slightly
 * from the exported fit centroid when the competition is a subset of the fit.
 * `/roles` returns an object, not a bare array, so an empty result can carry its reason.
 */
import { Inject, Injectable } from '@nestjs/common';
import { metricById, POSITION_GROUPS, type PositionGroupId } from '@scoutlens/shared';
import { DuckDbService, type Db } from '../data/duckdb.service';
import { readDims, VECTOR_SELECT, type VectorRow } from '../similarity/vector-layout';
import type { RoleSummary, RolesResult } from './roles.schemas';

/** Exemplars listed per role. */
const EXEMPLAR_COUNT = 5;

@Injectable()
export class RolesService {
  constructor(@Inject(DuckDbService) private readonly duck: DuckDbService) {}

  list(comp?: string, pos?: PositionGroupId): Promise<RolesResult> {
    return this.duck.withConnection((db) => this.run(db, comp, pos));
  }

  private async run(
    db: Db,
    comp: string | undefined,
    pos: PositionGroupId | undefined,
  ): Promise<RolesResult> {
    const compSeason = comp ?? (await this.defaultComp(db));
    if (!compSeason)
      return {
        comp_season: null,
        roles: [],
        empty_reason: 'No player profiles exist in this database.',
      };

    const where = [
      'ps.role_id IS NOT NULL',
      'v.comp_season = ?',
      ...(pos ? ['v.position_group = ?'] : []),
    ];
    const rows = await db.all<VectorRow>(
      `${VECTOR_SELECT} WHERE ${where.join(' AND ')}`,
      pos ? [compSeason, pos] : [compSeason],
    );
    if (rows.length === 0) {
      return {
        comp_season: compSeason,
        roles: [],
        empty_reason:
          'No roles are assigned here: roles need exported cluster centroids (data/ml roles) and enough profiled players in the position group.',
      };
    }

    const roles: RoleSummary[] = [];
    for (const group of POSITION_GROUPS) {
      const inGroup = rows.filter((r) => r.position_group === group);
      if (inGroup.length === 0) continue;
      const dims = await readDims(db, group);
      const byRole = new Map<number, VectorRow[]>();
      for (const r of inGroup) {
        if (r.role_id === null || r.z.length !== dims.length) continue;
        byRole.set(r.role_id, [...(byRole.get(r.role_id) ?? []), r]);
      }
      for (const [roleId, members] of [...byRole.entries()].sort((a, b) => a[0] - b[0])) {
        const mean = dims.map(
          (_, i) => members.reduce((s, m) => s + (m.z[i] as number), 0) / members.length,
        );
        const distance = (m: VectorRow) =>
          Math.hypot(...m.z.map((v, i) => v - (mean[i] as number)));
        roles.push({
          comp_season: compSeason,
          position_group: group,
          role_id: roleId,
          role_label: members[0]?.role_label ?? `${group} role ${roleId}`,
          size: members.length,
          centroid: dims.map((id, i) => ({
            metric_id: id,
            label: metricById(id)?.label ?? id,
            z: mean[i] as number,
          })),
          exemplars: [...members]
            .sort(
              (a, b) =>
                distance(a) - distance(b) || b.minutes - a.minutes || a.player_id - b.player_id,
            )
            .slice(0, EXEMPLAR_COUNT)
            .map((m) => ({
              player_id: m.player_id,
              name: m.name,
              team_name: m.team_name,
              minutes: m.minutes,
            })),
        });
      }
    }
    return {
      comp_season: compSeason,
      roles,
      empty_reason: roles.length ? null : 'No roles are assigned for this selection.',
    };
  }

  private async defaultComp(db: Db): Promise<string | null> {
    const [row] = await db.all<{ comp_season: string }>(
      'SELECT comp_season FROM player_vector GROUP BY comp_season ORDER BY count(*) DESC, comp_season LIMIT 1',
    );
    return row?.comp_season ?? null;
  }
}
