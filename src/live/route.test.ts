import { afterEach, beforeEach, expect, test, vi } from "vitest";
import weather from "./fixtures/weather.json";

const after = vi.hoisted(() => vi.fn());
vi.mock("next/server", () => ({ after }));

const get = async (city: string) => {
  vi.resetModules();
  const { GET } = await import("../app/api/live/[city]/route");
  return GET(new Request(`http://localhost/api/live/${city}`), { params: Promise.resolve({ city }) });
};

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-12-25T06:50:00+08:00") });
  vi.stubEnv("LTA_ACCOUNT_KEY", "");
  vi.stubEnv("DATA_GOV_SG_API_KEY", "");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("unknown city is 404", async () => {
  expect((await get("atlantis")).status).toBe(404);
  expect((await get("constructor")).status).toBe(404);
});

test("returns every feed with its own state and cache headers", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json((weather as Record<string, unknown>)[url.split("/api/")[1]!])));
  const pending = get("sg");
  await vi.advanceTimersByTimeAsync(3500);
  const res = await pending;
  const live = await res.json();
  // Cold start: rate limits mean air quality has not arrived yet, so a CDN may only hold this briefly.
  expect(live.weather.data.city.psi).toBeUndefined();
  expect(res.headers.get("cache-control")).toBe("public, s-maxage=8");
  expect(live.weather.state).toBe("live");
  expect(live.weather.data.stations.bishan.tempC).toBeTypeOf("number");
  for (const feed of [live.alerts, live.crowd, live.lifts]) expect(feed.state).toBe("off");
  expect(after).toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(40_000);
  const { GET } = await import("../app/api/live/[city]/route");
  const again = GET(new Request("http://localhost/api/live/sg"), { params: Promise.resolve({ city: "sg" }) });
  await vi.advanceTimersByTimeAsync(3500);
  const full = await again;
  expect((await full.json()).weather.data.city.psi).toBeDefined();
  expect(full.headers.get("cache-control")).toBe("public, s-maxage=60, stale-while-revalidate=300");
});

test("hanging upstreams still get an answer inside 4 s", async () => {
  vi.stubEnv("LTA_ACCOUNT_KEY", "k");
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  let live: any;
  void get("sg").then(async (res) => (live = await res.json()));
  await vi.advanceTimersByTimeAsync(3900);
  for (const feed of [live.weather, live.alerts, live.crowd, live.lifts]) expect(feed.state).toBe("error");
});
