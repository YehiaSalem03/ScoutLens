/** `/demo/club?id=22`: one club's card; 404 for anything that is not a club of the league. */
import { clubCard } from '@/lib/demo/club';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!/^[1-9]\d{0,8}$/.test(id)) return Response.json(null, { status: 404 });
  try {
    const club = await clubCard(Number(id));
    return Response.json(club, { status: club ? 200 : 404 });
  } catch {
    // The API did not answer, which says nothing about the club.
    return Response.json(null, { status: 503 });
  }
}
