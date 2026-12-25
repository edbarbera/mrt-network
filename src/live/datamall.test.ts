import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Station } from "../lib/types";
import fixtures from "./fixtures/datamall.json";
import stationsJson from "./fixtures/stations.json";
import { createDataMall, indexStations, parseAlerts, parseCrowd, parseLifts } from "./sg/datamall";

const stations = stationsJson as unknown as Station[];
const index = indexStations(stations);
const NOW = Date.parse("2026-12-25T09:45:00+08:00");
const row = (Station: string, CrowdLevel: string) =>
  ({ Station, CrowdLevel, StartTime: "2026-12-25T09:40:00+08:00", EndTime: "2026-12-25T09:50:00+08:00" });

const fetchMock = vi.fn();
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.stubGlobal("fetch", fetchMock.mockReset());
  vi.stubEnv("LTA_ACCOUNT_KEY", "secret-key");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("without a key every feed is off and nothing is fetched", async () => {
  vi.stubEnv("LTA_ACCOUNT_KEY", "");
  const lta = createDataMall(stations);
  for (const feed of await Promise.all([lta.alerts(100), lta.crowd(100), lta.lifts(100)])) {
    expect(feed).toEqual({ state: "off", source: "LTA DataMall", message: "LTA feed not connected" });
  }
  expect(fetchMock).not.toHaveBeenCalled();
});

test("old and new Circle Line codes reach the same station", () => {
  expect(index.station("CE1")?.id).toBe("bayfront");
  expect(index.station("CC34")?.id).toBe("bayfront");
  expect(index.station("CE2")?.id).toBe("marina-bay");
  expect(index.station("CC33")?.id).toBe("marina-bay");
  expect(index.line("CE1")).toBe("CCL");
});

test("alerts: normal, disrupted, and resumed with buses still running", () => {
  expect(parseAlerts(fixtures.normal, index)).toEqual({ normal: true, alerts: [], messages: [] });

  const { normal, alerts, messages } = parseAlerts(fixtures.disrupted, index);
  expect(normal).toBe(false);
  expect(messages[0]!.at).toBe("2017-12-11T09:11:27.000Z");
  expect(alerts).toEqual([{
    line: "NEL", direction: "HarbourFront",
    stations: ["boon-keng", "farrer-park", "little-india", "dhoby-ghaut"],
    message: messages[0]!.text,
    freeBus: "Boon Keng, Farrer Park, Little India, Dhoby Ghaut",
    shuttle: "Boon Keng, Farrer Park, Little India, Dhoby Ghaut (towards HarbourFront)",
  }]);

  const resumed = parseAlerts(fixtures.resumed, index);
  expect(resumed.normal).toBe(true);
  expect(resumed.alerts[0]).toMatchObject({ stations: [], freeBus: expect.stringContaining("Boon Keng") });
});

test("alerts: line names, Changi branch, shuttle areas and prose", () => {
  const segment = (s: object) => parseAlerts({ value: { Status: 2, AffectedSegments: [s] } }, index).alerts[0]!;
  expect(segment({ Line: "STL", Stations: "STC" })).toMatchObject({ line: "SKL", stations: ["sengkang"], message: "Train service disrupted" });
  expect(segment({ Line: "EWL", Stations: "CG1,CG2" }).line).toBe("CGL");
  expect(segment({ Line: "EWL", Stations: "EW4" }).line).toBe("EWL");
  expect(segment({ Line: "NSL", Stations: "NS17", FreePublicBus: "Free bus service island wide" }).freeBus).toBe("Free bus service island wide");
  expect(segment({ Line: "NSL", Stations: "NS17", FreeMRTShuttle: "NS17|CC15,NS24;EW4", MRTShuttleDirection: "Both" }).shuttle)
    .toBe("Bishan, Dhoby Ghaut; Tanah Merah");
});

test("a malformed alert payload is an error, never normal service", () => {
  expect(() => parseAlerts({}, index)).toThrow();
  expect(() => parseAlerts({ value: { AffectedSegments: [] } }, index)).toThrow();
});

test("crowd: levels are mapped, NA and unknown stations are left out", () => {
  const { levels } = parseCrowd({ value: [row("CC15", "h"), row("CC1", "NA"), row("XX9", "l"), row("CE1", "m")] }, index);
  expect(levels).toEqual([{ station: "bishan", level: "high" }, { station: "bayfront", level: "moderate" }]);
  expect(parseCrowd(fixtures.crowd, index).at).toBe(Date.parse("2021-09-15T09:40:00+08:00"));
});

test("crowd: an interchange takes its busiest line and a failed line is named", async () => {
  fetchMock.mockImplementation(async (url: string) => {
    const line = new URL(url).searchParams.get("TrainLine");
    if (line === "DTL" || line === "CEL") return new Response("", { status: 500 });
    return Response.json({ value: line === "NSL" ? [row("NS17", "l")] : line === "CCL" ? [row("CC15", "h")] : [] });
  });
  const feed = await createDataMall(stations).crowd(1000);
  expect(fetchMock).toHaveBeenCalledTimes(11);
  expect(feed.data).toEqual({ bishan: "high" });
  expect(feed.message).toBe("No current reading: DTL");
});

test("lifts: mapped to station and line", () => {
  expect(parseLifts(fixtures.lifts, index)).toEqual([{ station: "serangoon", line: "NEL", text: "Exit B Street level - Concourse" }]);
  expect(parseLifts({ value: [{ Line: "NEL", StationCode: "", StationName: "Serangoon MRT Station", LiftID: "B1L01" }] }, index))
    .toEqual([{ station: "serangoon", line: "NEL", text: "B1L01" }]);
});

test("alerts go stale on error and keep the time they were fetched", async () => {
  fetchMock.mockResolvedValueOnce(Response.json(fixtures.normal)).mockRejectedValue(new Error("down"));
  const lta = createDataMall(stations);
  const first = await lta.alerts(1000);
  expect(first).toMatchObject({ state: "live", at: new Date(NOW).toISOString() });
  await vi.advanceTimersByTimeAsync(2 * 60_000);
  expect(await lta.alerts(1000)).toMatchObject({ state: "stale", at: first.at, data: { normal: true } });
  await vi.advanceTimersByTimeAsync(20 * 60_000);
  expect(await lta.alerts(1000)).toMatchObject({ state: "error" });
});

test("a rejected key is reported without revealing it", async () => {
  fetchMock.mockImplementation(async () => new Response("", { status: 401 }));
  const feed = await createDataMall(stations).lifts(1000);
  expect(feed).toEqual({ state: "error", source: "LTA DataMall", message: "LTA rejected the account key" });
  expect(fetchMock.mock.calls[0]![1].headers.AccountKey).toBe("secret-key");
  expect(JSON.stringify(feed)).not.toContain("secret-key");
});
