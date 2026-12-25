/**
 * The data behind the chat's five main tools: one query file per tool, and here one read-only
 * connection per call.
 */
import { Inject, Injectable } from '@nestjs/common';
import { DuckDbService } from '../../../data/duckdb.service';
import { SimilarityService } from '../../../similarity/similarity.service';
import type { DataOutcome } from './figures';
import { findMatches, type FindMatchesArgs } from './find-matches.query';
import { playerReport, type PlayerReportArgs } from './player-report.query';
import { rankPlayers, type RankPlayersArgs, type Similar } from './rank-players.query';
import { rankTeams, type RankTeamsArgs } from './rank-teams.query';
import { teamReport, type TeamReportArgs } from './team-report.query';

@Injectable()
export class ScoutDataService {
  constructor(
    @Inject(DuckDbService) private readonly duck: DuckDbService,
    @Inject(SimilarityService) private readonly similarity: SimilarityService,
  ) {}

  /** The Similar page's own scoring, so the chat cannot disagree with it. */
  private readonly similar: Similar = (id, query) => this.similarity.similar(id, query);

  rankPlayers(args: RankPlayersArgs): Promise<DataOutcome> {
    return this.duck.withConnection((db) => rankPlayers(db, args, this.similar));
  }

  playerReport(args: PlayerReportArgs): Promise<DataOutcome> {
    return this.duck.withConnection((db) => playerReport(db, args, this.similar));
  }

  teamReport(args: TeamReportArgs): Promise<DataOutcome> {
    return this.duck.withConnection((db) => teamReport(db, args));
  }

  rankTeams(args: RankTeamsArgs): Promise<DataOutcome> {
    return this.duck.withConnection((db) => rankTeams(db, args));
  }

  findMatches(args: FindMatchesArgs): Promise<DataOutcome> {
    return this.duck.withConnection((db) => findMatches(db, args));
  }
}
