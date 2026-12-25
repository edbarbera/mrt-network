import { expect, test } from "vitest";
import { groupNotices } from "./notices";
import type { Notice } from "./types";

const n = (id: string, from: string, to: string): Notice => ({ id, title: id, body: "", lines: [], stations: [], from, to, source: "" });
const all = [n("lifts", "2026-10-15", "2027-02-28"), n("nye", "2026-12-31", "2026-12-31"), n("eve", "2026-12-24", "2026-12-24"), n("weekend", "2026-12-24", "2026-12-26")];
const ids = (iso: string) => Object.fromEntries(Object.entries(groupNotices(all, iso)).map(([k, v]) => [k, v.map((x: Notice) => x.id)]));

test("short changes in force are kept apart from long works", () => {
  expect(ids("2026-12-24")).toEqual({ today: ["eve", "weekend"], soon: ["nye"], ongoing: ["lifts"] });
});
test("finished notices drop out, and the last day still counts", () => {
  expect(ids("2026-12-26").today).toEqual(["weekend"]);
  expect(ids("2026-12-27").today).toEqual([]);
});
test("nothing over a week ahead", () => {
  expect(ids("2026-12-23").soon).toEqual(["eve", "weekend"]);
  expect(ids("2026-12-31")).toEqual({ today: ["nye"], soon: [], ongoing: ["lifts"] });
});
