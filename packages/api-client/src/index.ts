/**
 * Typed client for the ScoutLens API.
 *
 * `schema.ts` and `../openapi.json` are GENERATED (`pnpm gen:client` at the repo root) from the
 * running Nest app's OpenAPI document; CI fails when they drift from the API. Never edit them by
 * hand: change the zod schema in apps/api and regenerate.
 */
import createClient, { type ClientOptions } from 'openapi-fetch';
import type { components, paths } from './schema';

export type { components } from './schema';

export function createApiClient(options: ClientOptions) {
  return createClient<paths>(options);
}

export type Meta = components['schemas']['MetaDto_Output'];
export type PlayerSearchPage = components['schemas']['PlayerSearchPageDto_Output'];
