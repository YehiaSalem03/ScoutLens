/**
 * The data behind the chat's five main tools: one query file per tool, and here one read-only
 * connection per call.
 */
import { Inject, Injectable } from '@nestjs/common';
import { DuckDbService, type Db } from '../../../data/duckdb.service';
import { SimilarityService } from '../../../similarity/similarity.service';
import type { DataOutcome } from './figures';
import { findMatches, type FindMatchesArgs } from './find-matches.query';
import { playerReport, type PlayerReportArgs } from './player-report.query';
import { rankPlayers, type RankPlayersArgs, type Similar } from './rank-players.query';
import { rankTeams, type RankTeamsArgs } from './rank-teams.query';
import { seasonId } from './resolve';
import { teamReport, type TeamReportArgs } from './team-report.query';

@Injectable()
export class ScoutDataService {
  constructor(
    @Inject(DuckDbService) private readonly duck: DuckDbService,
    @Inject(SimilarityService) private readonly similarity: SimilarityService,
  ) {}

  /** The Similar page's own scoring, so the chat cannot disagree with it. */
  private readonly similar: Similar = (id, query) => this.similarity.similar(id, query);

  /** One connection per call, with the season the model named turned into its id. */
  private run<A extends { comp?: string | undefined }>(
    args: A,
    query: (db: Db, args: A) => Promise<DataOutcome>,
  ): Promise<DataOutcome> {
    return this.duck.withConnection(async (db) =>
      query(db, args.comp ? { ...args, comp: await seasonId(db, args.comp) } : args),
    );
  }

  rankPlayers(args: RankPlayersArgs): Promise<DataOutcome> {
    return this.run(args, (db, a) => rankPlayers(db, a, this.similar));
  }

  playerReport(args: PlayerReportArgs): Promise<DataOutcome> {
    return this.run(args, (db, a) => playerReport(db, a, this.similar));
  }

  teamReport(args: TeamReportArgs): Promise<DataOutcome> {
    return this.run(args, (db, a) => teamReport(db, a));
  }

  rankTeams(args: RankTeamsArgs): Promise<DataOutcome> {
    return this.run(args, (db, a) => rankTeams(db, a));
  }

  findMatches(args: FindMatchesArgs): Promise<DataOutcome> {
    return this.run(args, (db, a) => findMatches(db, a));
  }
}
