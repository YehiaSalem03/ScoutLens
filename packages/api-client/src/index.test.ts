import { expect, it } from 'vitest';
import { createApiClient } from './index';

it('sends typed query parameters to the search endpoint', async () => {
  const urls: string[] = [];
  const client = createApiClient({
    baseUrl: 'http://api.test',
    fetch: async (req) => {
      urls.push(req.url);
      return new Response(
        JSON.stringify({
          items: [],
          page: 1,
          page_size: 5,
          total: 0,
          sort: 'minutes',
          dir: 'desc',
          age_unknown_excluded: null,
        }),
        { headers: { 'content-type': 'application/json' } },
      );
    },
  });
  const { data } = await client.GET('/players/search', {
    params: { query: { q: 'ada', pos: 'ST', pageSize: 5 } },
  });
  expect(urls[0]).toBe('http://api.test/players/search?q=ada&pos=ST&pageSize=5');
  expect(data?.total).toBe(0);
});
