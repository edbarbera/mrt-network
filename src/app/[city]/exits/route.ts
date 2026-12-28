import { cities } from "@/cities";
import { ways } from "@/cities/content";
export const dynamic = "force-static";
export const generateStaticParams = () => Object.keys(cities).map((city) => ({ city }));
/** What every exit leads to, for search and the planner. Fetched once, when first needed. */
export async function GET(_: Request, { params }: { params: Promise<{ city: string }> }) {
  const { city } = await params;
  if (!cities[city]) return Response.json({}, { status: 404 });
  return Response.json(ways(city));
}
