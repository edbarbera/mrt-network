import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Station, Way } from "./types";
import { exitsFor, findPlace, isShut } from "./ways";

const json = (f: string) => JSON.parse(readFileSync(`src/cities/sg/${f}`, "utf8"));
const ways: Record<string, Way[]> = json("exits.json"), stations: Station[] = json("stations.json");
const day = "2026-12-28", codes = (id: string, place: string, iso = day) => exitsFor(ways[id], place, iso).map((w) => w.code);

describe("exits.json", () => {
  it("only names exits the station has, once each, with somewhere to go", () => {
    for (const [id, list] of Object.entries(ways)) {
      const has = stations.find((s) => s.id === id)!.exits.map((e) => e.code);
      expect(new Set(list.map((w) => w.code)).size, id).toBe(list.length);
      for (const w of list) { expect(has, id).toContain(w.code); expect(w.to.length, `${id} ${w.code}`).toBeGreaterThan(0); }
    }
  });
  it("covers every open station but Tanah Merah", () => {
    expect(stations.filter((s) => s.stops.some((x) => x.opened) && !ways[s.id]).map((s) => s.id)).toEqual(["tanah-merah"]);
  });
  it("keeps Bukit Panjang's two sets of exits apart", () => {
    expect(codes("bukit-panjang", "Junction 10")).toEqual(["B"]);
    expect(codes("bukit-panjang", "Petir Road")).toEqual(["LRT A", "LRT B"]);
  });
});

describe("finding an exit", () => {
  it("names the exit for a place", () => { expect(codes("bishan", "Raffles Institution")).toEqual(["C"]); });
  it("ignores floors in brackets, case and accents", () => { expect(codes("bishan", "junction 8")).toEqual(expect.arrayContaining(["A", "E"])); });
  it("puts the exit that lists the place first in front", () => { expect(codes("changi-airport", "Terminal 3")[0]).toBe("B"); });
  it("knows nothing about places it has no list for", () => { expect(codes("bishan", "Merlion")).toEqual([]); expect(codes("bishan", "")).toEqual([]); });
  it("leaves out shut exits until they reopen", () => {
    const w: Way[] = [{ code: "C", to: ["Mall"], closed: "Closed to 31 Aug 2027", until: "2027-08-31" }, { code: "D", to: ["Mall"], closed: "Closed since 2022" }];
    expect(exitsFor(w, "Mall", day)).toEqual([]);
    expect(isShut(w[0], "2027-08-31")).toBe(true);
    expect(exitsFor(w, "Mall", "2027-09-01").map((x) => x.code)).toEqual(["C"]);
  });
  it("matches the start of a name before its middle", () => { expect(findPlace([{ code: "A", to: ["Old Hill Street", "Hill Street (Northbound)"] }], "hill", day)).toBe("Hill Street"); });
});
