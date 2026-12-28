/** `/demo/card?route=scout&pick=B&guess=12`: the result card as an image, to save and to preview. */
import { loadResult } from '@/lib/demo/result';
import { readResult } from '@/lib/demo/result-link';
import { renderResult } from '@/lib/og/result-card';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  const query = readResult(new URL(request.url).searchParams);
  if (!query) return new Response(null, { status: 400 });
  return renderResult(() => loadResult(query));
}
