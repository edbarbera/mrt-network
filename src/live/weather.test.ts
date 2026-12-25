import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Station } from "../lib/types";
import payloads from "./fixtures/weather.json";
import stationsJson from "./fixtures/stations.json";
import { interpolate, km, parseOutlook, parseRegional, parseSensors, parseTwoHour, parseUv, parseWbgt } from "./sg/weather";

const stations = stationsJson as unknown as Station[];
const RECORDED = Date.parse("2026-12-25T06:50:00+08:00");
const fixtures = payloads as Record<string, any>;
const pathOf = (url: unknown) => String(url).split("/api/")[1]!;
const ok = (path: string) => Response.json(fixtures[path]);

let fetchMock: ReturnType<typeof vi.fn>;

/** Fresh module each time: the rate limiter is shared module state. */
async function weather() {
  vi.resetModules();
  return (await import("./sg/weather")).createWeather(stations);
}

beforeEach(() => {
  vi.useFakeTimers({ now: RECORDED });
  vi.stubEnv("DATA_GOV_SG_API_KEY", "");
  fetchMock = vi.fn(async (url: unknown) => ok(pathOf(url)));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("parses the recorded payloads", () => {
  const data = (path: string) => fixtures[path].data;
  expect(parseSensors(data("air-temperature"))).toMatchObject({ at: Date.parse("2026-12-25T06:48:00+08:00") });
  expect(parseSensors(data("air-temperature")).data).toHaveLength(6);
  expect(parseWbgt(data("weather?api=wbgt")).data).toContainEqual({ lat: 1.354825, lng: 103.852219, value: 25.1, heat: "Low" });
  expect(parseTwoHour(data("two-hr-forecast")).data.until).toBe(Date.parse("2026-12-25T08:30:00+08:00"));
  expect(parseOutlook(data("twenty-four-hr-forecast")).data).toMatchObject({ tempMin: 24, tempMax: 33, text: "Thundery Showers" });
  expect(parseRegional("psi_twenty_four_hourly")(data("psi")).data).toBe(43);
  expect(parseRegional("pm25_one_hourly")(data("pm25")).data).toBe(21);
  expect(parseUv(data("uv"))).toEqual({ at: Date.parse("2026-12-24T19:00:00+08:00"), data: 0 });
});

test("sensors with gaps are skipped, not read as zero", () => {
  const data = structuredClone(fixtures["air-temperature"].data);
  data.readings[0].data[0].value = null;
  data.readings[0].data[1].value = "NA";
  data.readings[0].data.push({ stationId: "S999", value: 30 });
  expect(parseSensors(data).data).toHaveLength(4);
});

test("interpolation leans to the nearest of three sensors and gives nothing when all are far", () => {
  const here = { lat: 1.35, lng: 103.85 };
  const near = { lat: 1.351, lng: 103.85, value: 30 };
  const far = [{ lat: 1.4, lng: 103.85, value: 20 }, { lat: 1.3, lng: 103.85, value: 20 }];
  expect(interpolate(here, [near, ...far])).toBeGreaterThan(29.9);
  const equal = [{ lat: 1.36, lng: 103.85, value: 20 }, { lat: 1.34, lng: 103.85, value: 30 }];
  expect(interpolate(here, equal)).toBeCloseTo(25, 5);
  // A fourth sensor has no say.
  expect(interpolate(here, [...equal, near, { lat: 1.37, lng: 103.85, value: 999 }])).toBeLessThan(31);
  expect(interpolate(here, [{ lat: 1.1, lng: 103.6, value: 20 }])).toBeUndefined();
  expect(interpolate(here, [])).toBeUndefined();
  expect(km({ lat: 1.3, lng: 103.8 }, { lat: 1.4, lng: 103.8 })).toBeCloseTo(11.06, 1);
});

test("maps readings to stations and leaves out what no sensor covers", async () => {
  const w = await weather();
  const first = w.read(3300);
  await vi.advanceTimersByTimeAsync(3300);
  await first;
  await vi.advanceTimersByTimeAsync(15_000);
  const feed = await w.read(3300);
  expect(feed).toMatchObject({ state: "live", at: "2026-12-24T22:49:00.000Z" });
  expect(feed.message).toBeUndefined();
  const bishan = feed.data!.stations["bishan"]!;
  expect(bishan).toMatchObject({ wbgtC: 25.1, heat: "Low", rainMm: 0, forecast: "Partly Cloudy (Day)" });
  expect(bishan.tempC).toBeGreaterThan(26);
  expect(bishan.tempC).toBeLessThan(27.8);
  // No trimmed gauge lies within 3 km of Tanah Merah.
  expect(feed.data!.stations["tanah-merah"]).not.toHaveProperty("rainMm");
  expect(feed.data!.city).toMatchObject({ tempMin: 24, tempMax: 33, psi: 43, pm25: 21, outlook: "Thundery Showers" });
  // Last UV reading is from the evening before.
  expect(feed.data!.city.uv).toBeUndefined();
});

test("a cold start answers within budget, stays under the rate limit, and keeps filling", async () => {
  const w = await weather();
  const read = w.read(3300);
  await vi.advanceTimersByTimeAsync(1000);
  const cold = await read;
  expect(fetchMock).toHaveBeenCalledTimes(5);
  expect(cold.state).toBe("live");
  expect(cold.data!.city.psi).toBeUndefined();
  const settled = w.settled();
  await vi.advanceTimersByTimeAsync(10_000);
  await settled;
  expect(fetchMock).toHaveBeenCalledTimes(9);
});

test("429 pauses every call, then retries", async () => {
  let refused = 0;
  fetchMock.mockImplementation(async (url: unknown) =>
    refused++ < 5 ? new Response('{"code":24}', { status: 429 }) : ok(pathOf(url)));
  const w = await weather();
  const read = w.read(3300);
  await vi.advanceTimersByTimeAsync(3300);
  expect(await read).toMatchObject({ state: "error" });
  await vi.advanceTimersByTimeAsync(6000);
  expect(fetchMock).toHaveBeenCalledTimes(5);
  await vi.advanceTimersByTimeAsync(30_000);
  expect((await w.read(0)).state).toBe("live");
});

test("an outage serves old readings as stale with their own time, then drops them", async () => {
  const w = await weather();
  const first = w.read(3300);
  await vi.advanceTimersByTimeAsync(15_000);
  await first;
  fetchMock.mockRejectedValue(new Error("down"));
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  const stale = w.read(3300);
  await vi.advanceTimersByTimeAsync(3300);
  // Heat stress is the oldest of the readings that failed to refresh.
  expect(await stale).toMatchObject({ state: "stale", at: "2026-12-24T22:30:00.000Z" });
  await vi.advanceTimersByTimeAsync(24 * 3600_000);
  const gone = w.read(3300);
  await vi.advanceTimersByTimeAsync(3300);
  const feed = await gone;
  expect(feed.state).toBe("error");
  expect(feed.data).toBeUndefined();
});

test("one missing endpoint is named and its fields are left out", async () => {
  fetchMock.mockImplementation(async (url: unknown) =>
    pathOf(url) === "relative-humidity" ? new Response("", { status: 500 }) : ok(pathOf(url)));
  const w = await weather();
  const read = w.read(3300);
  await vi.advanceTimersByTimeAsync(3300);
  const feed = await read;
  expect(feed).toMatchObject({ state: "live", message: "No current reading: humidity" });
  expect(feed.data!.stations["bishan"]).not.toHaveProperty("humidity");
});

test("sends the optional key as a header", async () => {
  vi.stubEnv("DATA_GOV_SG_API_KEY", "test-key");
  const w = await weather();
  const read = w.read(100);
  await vi.advanceTimersByTimeAsync(100);
  await read;
  expect(fetchMock.mock.calls[0]![1].headers).toEqual({ "x-api-key": "test-key" });
  expect(fetchMock).toHaveBeenCalledTimes(9);
});
