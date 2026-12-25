import { after } from "next/server";
import sgStations from "../../../../cities/sg/stations.json";
import type { Feed, Live, Station } from "../../../../lib/types";
import { createDataMall } from "../../../../live/sg/datamall";
import { createWeather } from "../../../../live/sg/weather";

/** Leaves room inside 4 s for the slowest feed; anything later lands in the cache for the next request. */
const BUDGET_MS = 3_300;
/** Rate-limited weather calls can take a while to finish filling the cache after the response. */
export const maxDuration = 60;

type City = { read(): Promise<Live>; settled(): Promise<unknown> };

function guard<T>(feed: Promise<Feed<T>>, source: string): Promise<Feed<T>> {
  return feed.catch((error) => {
    console.error(`live: ${source} failed`, error instanceof Error ? error.message : "unknown error");
    return { state: "error", source, message: "Feed is not available right now" };
  });
}

function singapore(): City {
  const stations = sgStations as unknown as Station[];
  const weather = createWeather(stations);
  const lta = createDataMall(stations);
  return {
    async read() {
      const [w, alerts, crowd, lifts] = await Promise.all([
        guard(weather.read(BUDGET_MS), "NEA via data.gov.sg"),
        guard(lta.alerts(BUDGET_MS), "LTA DataMall"),
        guard(lta.crowd(BUDGET_MS), "LTA DataMall"),
        guard(lta.lifts(BUDGET_MS), "LTA DataMall"),
      ]);
      return { now: new Date().toISOString(), weather: w, alerts, crowd, lifts };
    },
    settled: () => Promise.all([weather.settled(), lta.settled()]),
  };
}

const cities = new Map<string, City>([["sg", singapore()]]);

export async function GET(_request: Request, { params }: { params: Promise<{ city: string }> }) {
  const city = cities.get((await params).city);
  if (!city) return Response.json({ error: "Unknown city" }, { status: 404 });
  const live = await city.read();
  after(() => city.settled());
  // A cold start answers before air quality and outlook arrive; do not let a CDN hold on to the gap.
  const whole = live.weather.data?.city.psi !== undefined;
  return Response.json(live, { headers: { "Cache-Control": whole ? "public, s-maxage=60, stale-while-revalidate=300" : "public, s-maxage=8" } });
}
