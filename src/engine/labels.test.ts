import { describe, expect, it } from "vitest";
import { data } from "@/cities/sg/data";
import { buildNetwork, isOpen, openStops } from "@/lib/network";
import { placeLabels, plateOf, platesTouch, plateToPoint, RAIL, underPlate, type LabelIn, type LabelOut, type Plate, type Scene } from "./labels";
import { makeLayouts, type View } from "./layouts";
import { N } from "./polyline";

const iso = "2026-12-25", n = buildNetwork(data), layouts = makeLayouts(n, data.diagram, data.land);
const flat = (x: number, y: number, w: number, h: number): Plate => ({ x, y, w, h, cos: 1, sin: 0 });
const slant = (x: number, y: number, w: number, h: number): Plate => ({ x, y, w, h, cos: Math.SQRT1_2, sin: -Math.SQRT1_2 });

/** The real network as one view draws it, with type of an even width. */
function scene(view: View, k: number, o: { size?: number; middle?: string; screen?: [number, number]; force?: string[]; em?: number } = {}): Scene {
  const size = o.size ?? 14, em = o.em ?? 0.58, l = view === "minutes" ? layouts.minutes("city-hall", iso) : layouts.fixed[view];
  const at = (a: Float32Array, i: number): [number, number] => [a[i * 3] * k, a[i * 3 + 1] * k], width = (t: string) => t.length * size * em;
  const lw = Math.min(8.5, 1.9 + k * 0.75), items: LabelIn[] = [], dots: Scene["dots"] = [], rails: number[] = [];
  n.stations.forEach((s, i) => {
    if (!isOpen(s, iso)) return;
    const [x, y] = at(l.stations, i), stops = openStops(s, iso), lines = new Set(stops.map((q) => q.line)).size, r = lines > 1 ? lw * 0.8 + 2.5 : lw * 0.34;
    dots.push({ x, y, r });
    if (stops.every((q) => n.line.get(q.line)!.mode === "lrt") && k < 3) return;
    const words = s.name.split(" "), cut: [string, string] | undefined = s.name.length > 8 && words.length > 1 ? [words[0], words.slice(1).join(" ")] : undefined;
    items.push({ id: s.id, x, y, text: s.name, width: width(s.name), radius: r, side: 1, priority: lines > 1 ? 6 : 3, split: cut, splitWidth: cut && Math.max(...cut.map(width)), force: o.force?.includes(s.id) });
  });
  n.edges.forEach((e, i) => {
    if (e.trackFrom > iso) return;
    for (let q = 1; q < N; q++) rails.push(...at(l.edges, i * N + q - 1), ...at(l.edges, i * N + q), lw / 2);
  });
  const c = o.middle && items.find((i) => i.id === o.middle)!, [w, h] = o.screen ?? [1024, 820];
  const box = c ? ([c.x - w / 2, c.y - h / 2, c.x + w / 2, c.y + h / 2] as [number, number, number, number]) : undefined;
  return { items, dots, rails: Float32Array.from(rails), up: size * 0.46, down: size * 0.45, row: size * 1.1, view: box, leads: k >= 5 ? 0 : k >= 3 ? 5 : undefined, close: Math.min(1, Math.max(0, (k - 5) / 3)) };
}
const width = (it: LabelIn, l: LabelOut) => (l.lines.length === 2 ? it.splitWidth! : it.width);
/** Everything wrong with an arrangement, found without help from the placer. */
function faults(sc: Scene, out: Map<string, LabelOut>) {
  const names = sc.items.filter((i) => out.has(i.id)).map((i) => ({ i, l: out.get(i.id)!, p: plateOf(out.get(i.id)!, i.x, i.y, width(i, out.get(i.id)!), sc.up, sc.down) }));
  const bad: string[] = [];
  names.forEach((a, k) => {
    for (const b of names.slice(k + 1)) if (platesTouch(a.p, b.p)) bad.push(`${a.i.id} on ${b.i.id}`);
    for (const d of sc.dots) if (plateToPoint(a.p, d.x, d.y) < d.r) bad.push(`${a.i.id} on a dot`);
    const v = sc.view;
    if (v && a.i.x > v[0] && a.i.x < v[2] && a.i.y > v[1] && a.i.y < v[3]) {
      const ex = a.p.w * a.p.cos + a.p.h * Math.abs(a.p.sin), ey = a.p.w * Math.abs(a.p.sin) + a.p.h * a.p.cos;
      if (a.p.x - ex < v[0] || a.p.x + ex > v[2] || a.p.y - ey < v[1] || a.p.y + ey > v[3]) bad.push(`${a.i.id} cut off`);
    }
  });
  return bad;
}

describe("name geometry", () => {
  it("knows when two rectangles touch, slanted or not", () => {
    expect(platesTouch(flat(0, 0, 40, 6), flat(79, 0, 40, 6))).toBe(true);
    expect(platesTouch(flat(0, 0, 40, 6), flat(81, 0, 40, 6))).toBe(false);
    expect(platesTouch(flat(0, 0, 40, 6), flat(81, 0, 40, 6), 2)).toBe(true);
    // Their bounding boxes overlap, they do not.
    expect(platesTouch(slant(0, 0, 40, 6), slant(14, 14, 40, 6))).toBe(false);
    expect(platesTouch(slant(0, 0, 40, 6), slant(5, 5, 40, 6))).toBe(true);
    expect(platesTouch(flat(0, 0, 40, 6), slant(0, 30, 40, 6))).toBe(true);
    expect(platesTouch(flat(0, 0, 40, 6), slant(-40, 40, 40, 6))).toBe(false);
  });
  it("measures the way to a dot", () => {
    expect(plateToPoint(flat(0, 0, 10, 5), 13, 9)).toBeCloseTo(5);
    expect(plateToPoint(flat(0, 0, 10, 5), 3, 3)).toBe(0);
    expect(plateToPoint(slant(0, 0, 10, 5), 10, -10)).toBeCloseTo(Math.hypot(10, 10) - 10);
  });
  it("measures the track under a name", () => {
    expect(underPlate(flat(0, 0, 10, 5), 0, -50, 0, 50)).toBeCloseTo(10);
    expect(underPlate(flat(0, 0, 10, 5), 0, -50, 0, 50, 2)).toBeCloseTo(14);
    expect(underPlate(flat(0, 0, 10, 5), -50, 0, 50, 0)).toBeCloseTo(20);
    expect(underPlate(flat(0, 0, 10, 5), -50, 6, 50, 6)).toBe(0);
    expect(underPlate(slant(0, 0, 10, 5), -50, 50, 50, -50)).toBeCloseTo(20);
  });
});

describe("placing names", () => {
  const views: View[] = ["loop", "island", "minutes", "depth"], zooms = [1.5, 2.3, 4.1, 5.9, 11.3];
  for (const view of views) it(`never lets names touch in ${view}`, () => {
    // Wide Latin type and narrow, tall type, on a desk and on a phone.
    for (const k of zooms) for (const [em, size, screen] of [[0.58, 14, [1024, 820]], [0.32, 14, [1024, 820]], [0.58, 12, [390, 420]]] as const) {
      const sc = scene(view, k, { middle: "city-hall", em, size, screen: [...screen] });
      expect(faults(sc, placeLabels(sc)), `${view} at ${k}`).toEqual([]);
    }
  });
  it("names every downtown station close up", () => {
    const sc = scene("island", 11.3, { middle: "city-hall" }), out = placeLabels(sc), v = sc.view!;
    const here = sc.items.filter((i) => i.x > v[0] + 8 && i.x < v[2] - 8 && i.y > v[1] + 8 && i.y < v[3] - 8);
    expect(here.length).toBeGreaterThan(40);
    expect(here.filter((i) => !out.has(i.id)).map((i) => i.id)).toEqual([]);
  });
  it("keeps interchanges when names have to go", () => {
    const sc = scene("island", 5.9, { middle: "city-hall" }), out = placeLabels(sc), v = sc.view!;
    const here = sc.items.filter((i) => i.x > v[0] + 40 && i.x < v[2] - 40 && i.y > v[1] + 20 && i.y < v[3] - 20);
    expect(here.filter((i) => i.priority >= 6 && !out.has(i.id)).map((i) => i.id)).toEqual([]);
    expect(here.filter((i) => out.has(i.id)).length / here.length).toBeGreaterThan(0.75);
  });
  it("always shows the names it is told to", () => {
    const force = ["orchard", "somerset", "dhoby-ghaut", "city-hall", "raffles-place", "tanjong-pagar", "marina-bay", "telok-ayer", "downtown"];
    const sc = scene("island", 2.3, { middle: "city-hall", force }), out = placeLabels(sc);
    expect(force.filter((id) => !out.has(id))).toEqual([]);
  });
  it("prefers level names and one slant", () => {
    for (const k of zooms) {
      const got = [...placeLabels(scene("island", k, { middle: "city-hall" })).values()];
      expect(got.filter((l) => l.angle).length).toBeLessThan(got.length * 0.08);
      expect(new Set(got.map((l) => l.angle)).size).toBeLessThanOrEqual(2);
    }
  });
  it("leaves names where they were when nothing changed much", () => {
    const sc = scene("island", 5.9, { middle: "city-hall" }), a = placeLabels(sc), next = scene("island", 6, { middle: "city-hall" });
    const b = placeLabels({ ...next, items: next.items.map((i) => ({ ...i, last: a.get(i.id)?.slot })) });
    const both = [...a.keys()].filter((id) => b.has(id));
    expect(both.filter((id) => a.get(id)!.slot === b.get(id)!.slot).length / both.length).toBeGreaterThan(0.85);
  });
  it("keeps a name off panels", () => {
    const it0: LabelIn = { id: "a", x: 0, y: 0, text: "Bishan", width: 40, priority: 3, radius: 4, side: 1 };
    const sc: Scene = { items: [it0], dots: [{ x: 0, y: 0, r: 4 }], rails: new Float32Array(), up: 6, down: 6, row: 14 };
    expect(placeLabels(sc).get("a")!.slot).toBe("e");
    expect(placeLabels({ ...sc, blocks: [[6, -100, 200, 100]] }).get("a")!.slot).toBe("w");
  });
});
