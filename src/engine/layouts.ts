import type { Network } from "@/lib/network";
import { minutesFrom } from "@/lib/router";
import { km, stopOn } from "@/lib/network";
import type { Land, LngLat } from "@/lib/types";
import { diagramEdges, diagramPositions, geoUnits, type Diagram } from "./diagram";
import { angleOf, lerp, N, polar, resample, type P } from "./polyline";

export type View = "island" | "loop" | "minutes" | "depth";
export const VIEWS: View[] = ["island", "loop", "minutes", "depth"];

/** Where everything sits in one view. Same array shapes in every view, so any view can morph into any other. */
export type Layout = {
  view: View; origin?: string;
  /** x, y, z per station */ stations: Float32Array;
  /** x, y, z per sample, N samples per edge */ edges: Float32Array;
  /** x, y per main-outline vertex */ land: Float32Array;
  bounds: [number, number, number, number];
  minutes?: Map<string, number>;
};

export const UNITS_PER_MINUTE = 4;
const LAND_POINTS = 900;
/** The Loop's sheet: a stamp-shaped piece of paper. */
export const SHEET: [number, number, number, number] = [-262, -238, 282, 174];
const DEPTH_EXAGGERATION = 0.95; // units per metre
export const TYPICAL = { underground: -18, "at-grade": 0, elevated: 11 } as const;

export function levelMetres(n: Network, id: string, line?: string) {
  const s = n.station.get(id)!;
  const stop = (line && stopOn(s, line)) || s.stops[0];
  if (stop.level === "underground") return -(s.depthM ?? 18);
  return TYPICAL[stop.level];
}

export function makeLayouts(n: Network, d: Diagram, land: Land) {
  const index = new Map(n.stations.map((s, i) => [s.id, i]));
  const geo = new Map(n.stations.map((s) => [s.id, geoUnits(d, s.lng, s.lat)]));
  const toGeo = ([lng, lat]: LngLat) => geoUnits(d, lng, lat);
  const geoEdge = new Map(n.edges.map((e) => {
    const s = n.shapes[e.key];
    const pts = s?.length > 1 ? s.map(toGeo) : [geo.get(e.from)!, geo.get(e.to)!];
    // Tracks start at platforms, dots sit at the station centre: join them.
    return [e.key, resample([geo.get(e.from)!, ...pts, geo.get(e.to)!], N)] as const;
  }));
  const rings = land.outline.map((r) => r.map(toGeo)).sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
  const main = evenRing(rings[0], LAND_POINTS);
  const others = rings.slice(1);

  const pack = (view: View, at: (id: string) => P, edge: (key: string, i: number) => P[], outline: P[], z = false): Layout => {
    const stations = new Float32Array(n.stations.length * 3);
    n.stations.forEach((s, i) => { const p = at(s.id); stations.set([p[0], p[1], z ? levelMetres(n, s.id) * DEPTH_EXAGGERATION : 0], i * 3); });
    const edges = new Float32Array(n.edges.length * N * 3);
    n.edges.forEach((e, i) => {
      const pts = edge(e.key, i);
      const za = z ? levelMetres(n, e.from, e.line) * DEPTH_EXAGGERATION : 0, zb = z ? levelMetres(n, e.to, e.line) * DEPTH_EXAGGERATION : 0;
      for (let k = 0; k < N; k++) {
        const t = k / (N - 1), ease = t * t * (3 - 2 * t);
        edges.set([pts[k][0], pts[k][1], lerp(za, zb, ease)], (i * N + k) * 3);
      }
    });
    return { view, stations, edges, land: Float32Array.from(outline.flat()), bounds: boundsOf(stations) };
  };

  const loopAt = diagramPositions(n, d), loopEdges = diagramEdges(n, d, loopAt);
  const fixed = {
    island: pack("island", (id) => geo.get(id)!, (k) => geoEdge.get(k)!, main),
    depth: pack("depth", (id) => geo.get(id)!, (k) => geoEdge.get(k)!, main, true),
    loop: { ...pack("loop", (id) => loopAt.get(id)!, (k) => loopEdges.get(k)!, sheetRing(LAND_POINTS)), bounds: SHEET },
  };

  /** Distance from the centre is time; direction is the real compass bearing. */
  function minutes(origin: string, iso: string): Layout {
    const t = minutesFrom(n, origin, iso);
    const o = n.station.get(origin)!, og = geo.get(origin)!;
    const far = Math.max(30, ...t.values());
    const spot = new Map<string, { a: number; r: number }>();
    for (const s of n.stations) {
      const g = geo.get(s.id)!;
      const r = t.get(s.id) ?? Math.min(far + 8, km(o, s) * 2.2 + 8);
      spot.set(s.id, { a: s.id === origin ? 0 : angleOf([g[0] - og[0], g[1] - og[1]]), r: r * UNITS_PER_MINUTE });
    }
    const outer = far * UNITS_PER_MINUTE;
    const l = pack("minutes", (id) => polar(spot.get(id)!.a, spot.get(id)!.r), (_k, i) => {
      const e = n.edges[i];
      const a = spot.get(e.from)!, b = spot.get(e.to)!;
      const from = e.from === origin ? b.a : a.a, to = e.to === origin ? a.a : b.a;
      let da = to - from;
      if (da > 180) da -= 360;
      if (da < -180) da += 360;
      return Array.from({ length: N }, (_, k) => {
        const u = k / (N - 1);
        return polar(from + da * (u * u * (3 - 2 * u)), lerp(a.r, b.r, u));
      });
    }, Array.from({ length: LAND_POINTS }, (_, i) => polar(90 + (i * 360) / LAND_POINTS, outer + 14)));
    return { ...l, origin, minutes: t, bounds: [-outer - 14, -outer - 14, outer + 14, outer + 14] };
  }

  return { index, geo, fixed, minutes, others, water: land.water.map((r) => r.map(toGeo)), green: land.green.map((g) => ({ name: g.name, ring: g.ring.map(toGeo) })), toGeo };
}
export type Layouts = ReturnType<typeof makeLayouts>;

function boundsOf(s: Float32Array): [number, number, number, number] {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (let i = 0; i < s.length; i += 3) { a = Math.min(a, s[i]); c = Math.max(c, s[i]); b = Math.min(b, s[i + 1]); d = Math.max(d, s[i + 1]); }
  return [a, b, c, d];
}
const area = (r: P[]) => r.reduce((t, p, i) => { const q = r[(i + 1) % r.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

/** Clockwise on screen, evenly spaced, starting due east: so an island, a sheet and a disc line up vertex by vertex. */
function evenRing(ring: P[], count: number): P[] {
  let r = area(ring) < 0 ? [...ring].reverse() : [...ring];
  const cx = r.reduce((t, p) => t + p[0], 0) / r.length;
  const cy = r.reduce((t, p) => t + p[1], 0) / r.length;
  let start = 0, best = Infinity;
  r.forEach((p, i) => { const a = Math.abs(Math.atan2(p[1] - cy, p[0] - cx)) - p[0] * 1e-5; if (a < best) { best = a; start = i; } });
  r = [...r.slice(start), ...r.slice(0, start)];
  return resample([...r, r[0]], count + 1).slice(0, count);
}
function sheetRing(count: number): P[] {
  const [x0, y0, x1, y1] = SHEET, m = (y0 + y1) / 2;
  return resample([[x1, m], [x1, y1], [x0, y1], [x0, y0], [x1, y0], [x1, m]], count + 1).slice(0, count);
}
