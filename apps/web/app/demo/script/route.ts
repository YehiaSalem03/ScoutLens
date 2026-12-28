/** `/demo/script?route=scout`: the route's stops with their figures, or null when it cannot run. */
import { isRoute } from '@/components/demo/types';
import { buildScript } from '@/lib/demo/script';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  const route = new URL(request.url).searchParams.get('route');
  if (!isRoute(route)) return Response.json(null, { status: 400 });
  return Response.json(await buildScript(route));
}
