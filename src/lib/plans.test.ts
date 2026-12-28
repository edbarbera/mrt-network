import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Line, Plan, Station } from "./types";

const dir = "src/cities/sg", json = (f: string) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
const stations: Station[] = json("stations.json"), lines: Line[] = json("lines.json");
const open = stations.filter((s) => s.stops.some((x) => x.opened));
const plans = new Map<string, Plan>(open.map((s) => [s.id, json(`plans/${s.id}.json`)]));

describe("station maps", () => {
  it("covers every open station and nothing else", () => {
    expect(readdirSync(`${dir}/plans`).sort()).toEqual(open.map((s) => `${s.id}.json`).sort());
  });
  it.each(open.map((s) => [s.id, s] as const))("%s shows its exits, lines and floors", (id, s) => {
    const p = plans.get(id)!, known = new Set(lines.map((l) => l.id)), stops = s.stops.filter((x) => x.opened);
    expect(p.exits.map((e) => e.code).sort()).toEqual([...new Set(s.exits.map((e) => e.code))].sort());
    for (const e of p.exits) for (const v of [e.x, e.y, e.bx ?? 0, e.by ?? 0]) expect(Math.abs(v)).toBeLessThan(p.half);
    expect(p.labels.filter((l) => l.kind === "stop").map((l) => l.text[0]).sort()).toEqual(stops.map((x) => x.code).sort());
    for (const q of p.platforms) { expect(q.lines.every((l) => known.has(l))).toBe(true); expect(Math.hypot(q.x, q.y)).toBeLessThan(p.half); }
    for (const x of stops) expect(Object.keys(p.tracks)).toContain(x.line);
    expect(p.floors.length).toBeGreaterThan(1);
    expect(JSON.stringify(p.floors)).not.toMatch(/[()]|undefined|Staff|Faregates/);
  });
});
