import { cities } from "@/cities";
import { stories } from "@/cities/content";
export const dynamic = "force-static";
export const generateStaticParams = () => Object.keys(cities).map((city) => ({ city }));
/** Place names near each station, so a search for a sight finds its stop. */
export async function GET(_: Request, { params }: { params: Promise<{ city: string }> }) {
  const { city } = await params;
  if (!cities[city]) return Response.json({}, { status: 404 });
  return Response.json(Object.fromEntries(stories(city).map((s) => [s.id, [...s.see, ...s.eat].map((p) => p.name)])));
}
