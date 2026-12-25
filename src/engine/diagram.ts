import type { Network } from "@/lib/network";
import { angleOf, arc, fillet, N, resample, type P } from "./polyline";

/** One node of a hand-drawn line: a station (optionally nudged for this line) or a bend. `arc` curves about the origin. */
export type DiagramNode = { id: string; at?: P; arc?: boolean } | { via: P; r?: number; arc?: boolean };
export type DiagramPath = DiagramNode[];
export type Diagram = {
  at: Record<string, P>;
  paths: Record<string, DiagramPath[]>;
  /** Circles (LRT loops): an edge with both ends on one is drawn along it. */
  rounds: { c: P; r: number }[];
  centre: { lat: number; lng: number };
  /** Diagram units per kilometre for the geographic layouts, so the two share a size. */
  scale: number;
};

export function geoUnits(d: Diagram, lng: number, lat: number): P {
  const kx = 111.32 * Math.cos((d.centre.lat * Math.PI) / 180), ky = 110.57;
  return [(lng - d.centre.lng) * kx * d.scale, -(lat - d.centre.lat) * ky * d.scale];
}

/** Every station gets a place, including ones the diagram has never heard of. */
export function diagramPositions(n: Network, d: Diagram): Map<string, P> {
  const out = new Map<string, P>();
  for (const s of n.stations) if (d.at[s.id]) out.set(s.id, d.at[s.id]);
  // Between two placed stations on a branch: share the gap evenly.
  for (const l of n.lines) for (const b of l.branches) {
    let last = -1;
    b.forEach((id, i) => {
      if (!out.has(id)) return;
      if (last >= 0 && i - last > 1) {
        const a = out.get(b[last])!, c = out.get(id)!;
        for (let k = last + 1; k < i; k++) {
          const t = (k - last) / (i - last);
          out.set(b[k], [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]);
        }
      }
      last = i;
    });
  }
  // Otherwise move with the neighbourhood: geography plus the shift of the nearest placed stations.
  const placed = n.stations.filter((s) => out.has(s.id)).map((s) => ({ g: geoUnits(d, s.lng, s.lat), p: out.get(s.id)! }));
  for (const s of n.stations) {
    if (out.has(s.id)) continue;
    const g = geoUnits(d, s.lng, s.lat);
    const near = placed.map((x) => ({ x, w: 1 / (Math.hypot(x.g[0] - g[0], x.g[1] - g[1]) ** 2 + 1) })).sort((a, b) => b.w - a.w).slice(0, 4);
    const sum = near.reduce((t, q) => t + q.w, 0) || 1;
    out.set(s.id, [
      g[0] + near.reduce((t, q) => t + q.w * (q.x.p[0] - q.x.g[0]), 0) / sum,
      g[1] + near.reduce((t, q) => t + q.w * (q.x.p[1] - q.x.g[1]), 0) / sum,
    ]);
  }
  return out;
}

/** Splits each drawn line at its stations, giving one polyline per network edge. */
export function diagramEdges(n: Network, d: Diagram, pos: Map<string, P>): Map<string, P[]> {
  const out = new Map<string, P[]>();
  const point = (x: DiagramNode): P => ("via" in x ? x.via : x.at ?? pos.get(x.id) ?? [0, 0]);
  for (const [line, paths] of Object.entries(d.paths)) for (const path of paths) {
    // Stations the drawing omits (opened since) are ignored here and fall through to straight edges below.
    const nodes = path.filter((x) => "via" in x || pos.has(x.id));
    // Dense polyline with a marker at each station.
    let run: P[] = [], prevId = "";
    nodes.forEach((x, i) => {
      const p = point(x);
      if (i === 0) { run = [p]; prevId = "id" in x ? x.id : ""; return; }
      const start = run[run.length - 1];
      const curve = x.arc ? arc(start, p) : [start, p];
      if ("via" in x) {
        const nx = nodes[i + 1];
        if (!nx) return;
        const r = x.r ?? 6;
        const q = point(nx);
        // Approach along the incoming curve, leave along the outgoing one, round the corner between.
        const inLen = trim(curve, r);
        const outCurve = nx.arc ? arc(p, q) : [p, q];
        const outTrim = trim([...outCurve].reverse(), r).reverse();
        const a = inLen[inLen.length - 1], c = outTrim[0];
        run.push(...inLen.slice(1), ...fillet(a, p, c, 1e9));
        // If the next leg is an arc it must begin from the rounded corner's exit.
      } else {
        run.push(...curve.slice(1));
        if (prevId) out.set(`${line}:${prevId}:${x.id}`, run);
        run = [p]; prevId = x.id;
      }
    });
  }
  const result = new Map<string, P[]>();
  for (const e of n.edges) {
    const f = out.get(`${e.line}:${e.from}:${e.to}`), b = out.get(`${e.line}:${e.to}:${e.from}`);
    const a = pos.get(e.from)!, c = pos.get(e.to)!;
    let pts = f ?? (b ? [...b].reverse() : undefined);
    if (!pts) {
      const on = d.rounds.find((o) => Math.abs(dist(a, o.c) - o.r) < 0.05 && Math.abs(dist(c, o.c) - o.r) < 0.05);
      pts = on ? arc([a[0] - on.c[0], a[1] - on.c[1]], [c[0] - on.c[0], c[1] - on.c[1]], 10).map(([x, y]) => [x + on.c[0], y + on.c[1]] as P) : [a, c];
    }
    result.set(e.key, resample(pts, N));
  }
  return result;
}

const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Cuts `r` off the end of a polyline (never more than half of it). */
function trim(pts: P[], r: number): P[] {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += dist(pts[i], pts[i - 1]);
  let left = Math.min(r, total * 0.49);
  const out = pts.map((p) => [...p] as P);
  while (out.length > 1) {
    const a = out[out.length - 2], b = out[out.length - 1], s = dist(a, b);
    if (s > left) { const t = left / s; out[out.length - 1] = [b[0] + (a[0] - b[0]) * t, b[1] + (a[1] - b[1]) * t]; break; }
    left -= s; out.pop();
  }
  return out;
}
export { angleOf };
