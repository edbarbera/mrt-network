import { beforeEach, expect, test, vi } from "vitest";
import type { Station } from "./types";

const box = new Map<string, string>();
let a: typeof import("./album");
beforeEach(async () => {
  box.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v) });
  vi.resetModules();
  a = await import("./album");
});
const stored = () => JSON.parse(box.get("alight:album:sg")!);
const file = (stations: object, more = {}) => JSON.stringify({ app: "alight", kind: "album", v: 1, city: "sg", stations, ...more });

test("collects, remembers and undoes", () => {
  expect(a.isCollected("sg", "bishan")).toBe(false);
  a.collect("sg", "bishan", { how: "near", date: "2026-12-24" });
  expect(a.isCollected("sg", "bishan")).toBe(true);
  expect(stored()).toEqual({ v: 1, stations: { bishan: { how: "near", date: "2026-12-24" } } });
  a.uncollect("sg", "bishan");
  expect(a.isCollected("sg", "bishan")).toBe(false);
  expect(stored().stations).toEqual({});
});
test("keeps the better postmark", () => {
  a.collect("sg", "bishan", { how: "before" });
  a.collect("sg", "bishan", { how: "near", date: "2026-12-24" });
  a.collect("sg", "bishan", { how: "before" });
  a.collect("sg", "bishan", { how: "near", date: "2027-01-02" });
  expect(a.readAlbum("sg").get("bishan")).toEqual({ how: "near", date: "2026-12-24" });
});
test("ignores storage it cannot read", () => {
  for (const x of [null, 1, [], { v: 2, stations: {} }, { v: 1 }]) expect(a.parseStored(x).size).toBe(0);
  expect([...a.parseStored({ v: 1, stations: { a: { how: "near" }, b: { how: "before" }, c: null, d: { how: "near", date: "2026-01-01" } } }).keys()]).toEqual(["b", "d"]);
});
test("a file goes out and comes back, and importing never loses a stamp", () => {
  a.collect("sg", "bishan", { how: "near", date: "2026-12-24" });
  const out = JSON.stringify(a.exportAlbum("sg"));
  a.uncollect("sg", "bishan"); a.collect("sg", "bugis", { how: "before" });
  expect(a.importAlbum("sg", out, () => true)).toEqual({ added: 1, total: 1 });
  expect([...a.readAlbum("sg").keys()].sort()).toEqual(["bishan", "bugis"]);
});
test("refuses files that are not albums, and stations it does not know", () => {
  for (const t of ["no", "null", "{}", file({}, { v: 9 }), file({}, { city: "xx" })]) expect(() => a.importAlbum("sg", t, () => true)).toThrow();
  expect(a.importAlbum("sg", file({ atlantis: { how: "before" }, bugis: { how: "before" } }), (id) => id === "bugis")).toEqual({ added: 1, total: 1 });
});
test("distance uses the nearest exit", () => {
  const s = { lat: 1.3, lng: 103.8, exits: [{ code: "A", lat: 1.309, lng: 103.8 }] } as unknown as Station;
  expect(a.kmToStation(s, { lat: 1.31, lng: 103.8 })).toBeLessThan(a.NEAR_KM);
  expect(a.kmToStation({ ...s, exits: [] }, { lat: 1.31, lng: 103.8 })).toBeGreaterThan(1);
});
