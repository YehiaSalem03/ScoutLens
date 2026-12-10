import { Inject, Injectable } from '@nestjs/common';
import { DuckDbService } from '../../data/duckdb.service';
import type { KnownName } from '../grounding/validator';

/**
 * Every player, team and competition name in the database, for validator rule 4 (no typed names).
 *
 * Design position: read once and memoised, like `data_version`: the database is read-only and
 * replaced as a whole. Player nicknames become aliases so "Vardy" and "Jamie Vardy" both trip the
 * rule. Failure prevented: the model typing a name the registry never offered, which could attach
 * a real figure to the wrong person.
 */
@Injectable()
export class KnownNamesService {
  private cached: Promise<KnownName[]> | undefined;

  constructor(@Inject(DuckDbService) private readonly duck: DuckDbService) {}

  get(): Promise<KnownName[]> {
    this.cached ??= this.read();
    this.cached.catch(() => {
      this.cached = undefined;
    });
    return this.cached;
  }

  private read(): Promise<KnownName[]> {
    return this.duck.withConnection(async (db) => {
      const players = await db.all<{ name: string; nickname: string | null }>(
        'SELECT name, nickname FROM players WHERE name IS NOT NULL',
      );
      const teams = await db.all<{ name: string }>(
        'SELECT DISTINCT name FROM teams WHERE name IS NOT NULL',
      );
      const comps = await db.all<{ name: string }>(
        'SELECT DISTINCT name FROM competitions WHERE name IS NOT NULL',
      );
      return [
        ...players.map((p): KnownName => ({
          name: p.name,
          kind: 'player',
          ...(p.nickname && p.nickname !== p.name ? { aliases: [p.nickname] } : {}),
        })),
        ...teams.map((t): KnownName => ({ name: t.name, kind: 'team' })),
        ...comps.map((c): KnownName => ({ name: c.name, kind: 'competition' })),
      ];
    });
  }
}
