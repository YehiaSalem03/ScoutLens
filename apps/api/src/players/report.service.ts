/**
 * Report assembly. Design position: a thin composition of existing services (header, dashboard,
 * shot map, similarity, meta). Each piece is requested independently and a failure becomes an
 * entry in `failed_cards` (or `similar.available = false`), so one broken card never costs the
 * reader the whole report, the same isolation rule as the dashboards.
 */
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Card } from '@scoutlens/shared';
import { MetaService } from '../meta/meta.service';
import { SimilarityService } from '../similarity/similarity.service';
import { PlayersService } from './players.service';
import type { ReportPayload } from './report.schemas';
import { buildReportSummary } from './report.summary';

const SIMILAR_LIMIT = 5;
const DASHBOARD_CARDS = ['highlights', 'radar'] as const;

@Injectable()
export class ReportService {
  private readonly logger = new Logger(ReportService.name);

  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
    @Inject(SimilarityService) private readonly similarity: SimilarityService,
    @Inject(MetaService) private readonly meta: MetaService,
  ) {}

  async report(playerId: number, comp?: string): Promise<ReportPayload> {
    // The header decides the competition-season every other piece is read from; a 404 here is real.
    const header = await this.players.header(playerId, comp);
    const season = header.comp_season;
    const [dashboard, shots, similar, meta] = await Promise.allSettled([
      this.players.dashboard(playerId, season, 'season'),
      this.players.pitch(playerId, 'shots', season),
      this.similarity.similar(playerId, { comp: season, limit: SIMILAR_LIMIT }),
      this.meta.getMeta(),
    ]);
    if (meta.status === 'rejected') throw meta.reason;

    const cards: Card[] = [];
    const failed: string[] = [];
    if (dashboard.status === 'fulfilled') {
      for (const id of DASHBOARD_CARDS) {
        const card = dashboard.value.charts.find((c) => c.id === id);
        if (card) cards.push(card);
        else failed.push(id);
      }
    } else {
      this.logger.error(`report dashboard failed: ${String(dashboard.reason)}`);
      failed.push(...DASHBOARD_CARDS);
    }
    if (shots.status === 'fulfilled') cards.push(shots.value);
    else {
      this.logger.error(`report shot map failed: ${String(shots.reason)}`);
      failed.push('shot_map');
    }

    const comps = meta.value.competitions.find((c) => c.comp_season === season);
    return {
      header,
      summary: {
        sentences: buildReportSummary(header, cards.find((c) => c.id === 'highlights') ?? null),
        source: 'deterministic',
      },
      cards,
      failed_cards: failed,
      similar:
        similar.status === 'fulfilled'
          ? {
              available: similar.value.available,
              reason: similar.value.reason,
              rows: similar.value.results.slice(0, SIMILAR_LIMIT).map((r) => ({
                player_id: r.player_id,
                name: r.name,
                nickname: r.nickname,
                team_name: r.team_name,
                comp_season: r.comp_season,
                position_group: r.position_group,
                role_label: r.role_label,
                minutes: r.minutes,
                score: r.score,
              })),
            }
          : { available: false, reason: 'Similar players could not be computed.', rows: [] },
      data_window: {
        comp_season: season,
        competition_name: header.competition_name,
        season_name: header.season_name,
        matches_ingested: comps?.matches_ingested ?? null,
        matches_claimed: comps?.matches_claimed ?? null,
        data_version: meta.value.data_version,
        built_at: meta.value.built_at,
      },
      attribution: meta.value.attribution,
      generated_at: new Date().toISOString(),
    };
  }
}
