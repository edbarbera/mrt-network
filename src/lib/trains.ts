import { serviceNow, type CityTime } from "./clock";
import { edgeBetween, type Network } from "./network";
import { tripsOn, type DayKind, type Pattern, type Trip } from "./timetable";

/**
 * Every train of the day, where the timetable says it should be. This is not tracking, and every surface that
 * shows it says so.
 */
type Track = { from: number; stations: string[]; edges: { index: number; reverse: boolean }[]; at: number[] };
export type Run = { line: string; track: Track; start: number; end: number; /** the minute it sets off again as the next lap */ on?: number; joined: boolean };
export type Train = { id: string; line: string; to: string; edge: number; t: number; dwell: boolean; alpha: number };
const DWELL = 0.5; // minutes at the platform, taken off the end of each leg

export type ServiceNight = { kind: DayKind; /** the service day */ iso?: string; late?: { minutes: number; not: string[] } };
export function makeRuns(n: Network, asOf: string, { kind, iso, late }: ServiceNight = { kind: "weekday" }): Run[] {
  const index = new Map(n.edges.map((e, i) => [e.key, i])), tracks = new Map<Pattern, Track | null>();
  // The longest stretch that is open: until a new station opens, trains turn back before it.
  const track = (p: Pattern): Track | null => {
    const { line, stops } = p.path;
    let best = [0, 0];
    for (let i = 0, from = 0; i < stops.length; i++) {
      if (i) { const e = edgeBetween(n, line, stops[i - 1], stops[i]); if (!e || e.future || e.openFrom > asOf) from = i; }
      if (i - from > best[1] - best[0]) best = [from, i];
    }
    const [a, b] = best;
    if (a === b) return null;
    const stations = stops.slice(a, b + 1);
    return { from: p.at[a], stations, at: p.at.slice(a, b + 1).map((m) => m - p.at[a]), edges: stations.slice(1).map((id, i) => { const e = edgeBetween(n, line, stations[i], id)!; return { index: index.get(e.key)!, reverse: e.from !== stations[i] }; }) };
  };
  const day = iso ?? asOf, trips = tripsOn(n, kind, day);
  const all = late && !n.timetable.days[day] ? [...trips, ...encore(trips, late)] : trips, runs: Run[] = [];
  for (const { run, start, then, after } of all) {
    if (!tracks.has(run)) tracks.set(run, track(run));
    const t = tracks.get(run);
    if (t) runs.push({ line: run.path.line, track: t, start: start + t.from, end: start + t.from + t.at[t.at.length - 1], on: then?.start, joined: !!after });
  }
  return runs;
}

/** Announced late nights whose timetable is not out yet: the last hour of trains again, for as long as was promised. */
function encore(trips: Trip[], { minutes, not }: { minutes: number; not: string[] }): Trip[] {
  const lines = new Map<string, Trip[]>(), out: Trip[] = [];
  for (const t of trips) if (!not.includes(t.run.path.line)) lines.set(t.run.path.line, [...(lines.get(t.run.path.line) ?? []), t]);
  for (const all of lines.values()) {
    const longest = Math.max(...all.map((t) => t.run.path.stops.length)), final = Math.max(...all.filter((t) => t.run.path.stops.length > longest * 0.8).map((t) => t.start));
    const hour = all.filter((t) => t.start > final - 60 && t.start <= final);
    for (let shift = 60; shift - 60 < minutes; shift += 60) for (const t of hour) if (t.start + shift <= final + minutes) out.push({ run: t.run, start: t.start + shift });
  }
  return out;
}

export function trainsAt(_: Network, runs: Run[], time: CityTime): Train[] {
  const now = serviceNow(time), out: Train[] = [];
  runs.forEach((r, ri) => {
    if (now < r.start || now >= (r.on ?? r.end)) return;
    const { at, edges, stations } = r.track, e = now - r.start, last = at.length - 1;
    let i = 1;
    while (i < last && at[i] <= e) i++;
    const leg = at[i] - at[i - 1], moving = Math.max(0.2, i === last ? leg : leg - DWELL), raw = Math.min(1, (e - at[i - 1]) / moving);
    const eased = raw * raw * (3 - 2 * raw), edge = edges[i - 1];
    const alpha = Math.min(1, r.joined ? 1 : e / 0.5, r.on !== undefined ? 1 : (r.end - now) / 0.5);
    out.push({ id: `${ri}`, line: r.line, to: stations[i], edge: edge.index, t: edge.reverse ? 1 - eased : eased, dwell: raw >= 1, alpha });
  });
  return out;
}

/** Is anything running, and if not, when does the first train leave? */
export function serviceState(runs: Run[], time: CityTime): { running: boolean; startsIn?: number } {
  const now = serviceNow(time);
  if (runs.some((r) => now >= r.start && now <= r.end)) return { running: true };
  const first = Math.min(...runs.map((r) => r.start));
  return { running: false, startsIn: Math.round(first - (now >= 1440 ? now - 1440 : now)) };
}
