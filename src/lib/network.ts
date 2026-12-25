import type { Timetable } from "./timetable";
import type { Line, LngLat, Ops, Station, Stop } from "./types";

export type Edge = {
  key: string; line: string; from: string; to: string;
  minutes: number; km: number; future: boolean;
  /** Both ends open: riders can use it. */
  openFrom: string;
  /** Trains running on it, perhaps past a station that is still shut. Never later than openFrom; use it for drawing. */
  trackFrom: string;
};
export type Network = {
  lines: Line[]; line: Map<string, Line>;
  stations: Station[]; station: Map<string, Station>;
  edges: Edge[]; edge: Map<string, Edge>;
  /** station id -> edges touching it */
  touching: Map<string, Edge[]>;
  shapes: Record<string, LngLat[]>;
  ops: Ops; timetable: Timetable;
};

const R = 6371;
export function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * R;
}
const lengthOf = (pts: LngLat[]) => {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += km({ lng: pts[i - 1][0], lat: pts[i - 1][1] }, { lng: pts[i][0], lat: pts[i][1] });
  return d;
};

export const openDate = (s?: { opened?: string; expected?: string }) => {
  if (!s) return "9999";
  if (s.opened) return s.opened;
  return fuzzyDate(s.expected);
};
/** Announced dates come as "2028", "mid-2030s", "late 2030s" or ISO. Used for ordering and the timeline only. */
export function fuzzyDate(x?: string) {
  if (!x) return "9999";
  if (/^\d{4}-\d{2}-\d{2}$/.test(x)) return x;
  if (/^\d{4}-\d{2}$/.test(x)) return `${x}-28`;
  const y = x.match(/(\d{4})(s?)/);
  if (!y) return "9999";
  if (y[2]) return `${Number(y[1]) + (/early/i.test(x) ? 2 : /late/i.test(x) ? 9 : 5)}-12-31`;
  return `${y[1]}-${/early/i.test(x) ? "03-31" : /mid/i.test(x) ? "06-30" : "12-31"}`;
}
export const stopOn = (s: Station, line: string): Stop | undefined => s.stops.find((x) => x.line === line);

export function buildNetwork(d: { lines: Line[]; stations: Station[]; shapes: Record<string, LngLat[]>; ops: Ops; timetable: Timetable }): Network {
  const station = new Map(d.stations.map((s) => [s.id, s]));
  const line = new Map(d.lines.map((l) => [l.id, l]));
  const edges: Edge[] = [];
  const edge = new Map<string, Edge>();
  const touching = new Map<string, Edge[]>();
  for (const l of d.lines) {
    for (const branch of l.branches) {
      for (let i = 1; i < branch.length; i++) {
        const from = branch[i - 1], to = branch[i];
        const key = `${l.id}:${from}:${to}`;
        if (edge.has(key) || edge.has(`${l.id}:${to}:${from}`)) continue;
        const a = station.get(from), b = station.get(to);
        if (!a || !b) continue;
        const dist = d.shapes[key] ? Math.max(lengthOf(d.shapes[key]), km(a, b)) : km(a, b) * 1.12;
        const openFrom = [openDate(stopOn(a, l.id)), openDate(stopOn(b, l.id))].sort()[1];
        const trackFrom = [a, b].map((s) => stopOn(s, l.id)?.passedFrom ?? openDate(stopOn(s, l.id))).sort()[1];
        // Fallback pace: about 45 km/h average between stops plus a half-minute dwell.
        const minutes = d.ops.runMinutes[key] ?? d.ops.runMinutes[`${l.id}:${to}:${from}`] ?? Math.max(1, dist / 0.75 + 0.5);
        const e: Edge = { key, line: l.id, from, to, minutes, km: dist, openFrom, trackFrom, future: !stopOn(a, l.id)?.opened || !stopOn(b, l.id)?.opened };
        edges.push(e); edge.set(key, e);
        for (const id of [from, to]) touching.set(id, [...(touching.get(id) ?? []), e]);
      }
    }
  }
  return { lines: d.lines, line, stations: d.stations, station, edges, edge, touching, shapes: d.shapes, ops: d.ops, timetable: d.timetable };
}

export function edgeBetween(n: Network, line: string, a: string, b: string) {
  return n.edge.get(`${line}:${a}:${b}`) ?? n.edge.get(`${line}:${b}:${a}`);
}
export const openStops = (s: Station, iso: string) => s.stops.filter((x) => x.opened && x.opened <= iso);
export const isOpen = (s: Station, iso: string) => openStops(s, iso).length > 0;
/** Codes shown to a reader today; stops not open yet are kept apart. */
export const codesOf = (n: Network, s: Station, iso: string) =>
  openStops(s, iso).map((x) => ({ code: x.code, line: x.line, color: n.line.get(x.line)!.color }));
/** The date the network is on. Stations that open at noon are still shut that morning, so it stays on the day before. */
export function networkDate(iso: string, minutes: number, opensAt: Record<string, number>) {
  if (minutes >= (opensAt[iso] ?? 0)) return iso;
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
