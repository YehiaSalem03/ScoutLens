import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG } from '../config/config.module';
import type { Env } from '../config/env';
import { DuckDbService } from '../data/duckdb.service';
import type { Meta } from './meta.schemas';

/** Credit line and logo duty from the StatsBomb Open Data licence (docs/DATA_LICENCES.md, section 1.4). */
const ATTRIBUTION = {
  text: 'Data provided by StatsBomb',
  url: 'https://github.com/statsbomb/open-data',
  logo_required: true,
} as const;

interface MetaRow {
  data_version: string;
  built_at: string;
  pipeline_version: string;
  xg_model_id: string;
  xt_grid_id: string;
  coverage: unknown;
}

@Injectable()
export class MetaService {
  constructor(
    @Inject(DuckDbService) private readonly duck: DuckDbService,
    @Inject(APP_CONFIG) private readonly env: Env,
  ) {}

  getMeta(): Promise<Meta> {
    return this.duck.withConnection(async (db) => {
      const [row] = await db.all<MetaRow>(
        'SELECT data_version, CAST(built_at AS VARCHAR) AS built_at, pipeline_version, xg_model_id, xt_grid_id, CAST(coverage AS VARCHAR) AS coverage FROM meta LIMIT 1',
      );
      if (!row) throw new Error('meta table is empty: rebuild the database');
      const competitions = await db.all<Meta['competitions'][number]>(
        `SELECT comp_season, name AS competition, season_name AS season, kind,
                matches_claimed::INTEGER AS matches_claimed, matches_ingested::INTEGER AS matches_ingested
         FROM competitions ORDER BY comp_season`,
      );
      const [age] = await db.all<{ players: number; with_age: number }>(
        `SELECT count(DISTINCT player_id)::INTEGER AS players,
                count(DISTINCT player_id) FILTER (WHERE age_at_start IS NOT NULL)::INTEGER AS with_age
         FROM player_season`,
      );
      const players = age?.players ?? 0;
      const withAge = age?.with_age ?? 0;
      return {
        data_version: row.data_version,
        built_at: row.built_at,
        pipeline_version: row.pipeline_version,
        xg_model_id: row.xg_model_id,
        xt_grid_id: row.xt_grid_id,
        scope: this.env.DATA_SCOPE,
        competitions,
        coverage: parseCoverage(row.coverage),
        age_coverage: {
          players,
          players_with_age: withAge,
          pct: players === 0 ? 0 : Math.round((withAge / players) * 1000) / 10,
        },
        attribution: { ...ATTRIBUTION },
      };
    });
  }
}

function parseCoverage(raw: unknown): Meta['coverage'] {
  if (typeof raw !== 'string') return [];
  const parsed: unknown = JSON.parse(raw);
  return Array.isArray(parsed) ? (parsed as Meta['coverage']) : [];
}
