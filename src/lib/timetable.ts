import type { Network } from "./network";
import { runsThrough } from "./router";

export type DayKind = "weekday" | "sat" | "sun";
/** The operator's whole timetable, packed by scripts/build-timetable.mjs. Times are in units of ten seconds. */
export type Timetable = {
  source: string; accessed: string; from: string; stations: string[];
  paths: { line: string; sign?: string; stops: number[] }[];
  /** path, then the time from each departure to the next, and at the end to the last arrival */
  runs: number[][];
  /** For a kind of day, or one date with special hours: a run, its first start, then the gaps between starts. */
  days: Record<string, number[][]>;
};
const UNIT = 1 / 6;

export type Path = { line: string; sign?: string; stops: string[] };
/** How one train runs: `at` is minutes from its start to each departure, and to the last arrival. */
export type Pattern = { path: Path; at: number[] };
/** One train. `then` is what the same train goes on to do without emptying, as on the Circle Line. */
export type Trip = { run: Pattern; start: number; then?: Trip; after?: boolean };

const plans = new WeakMap<Timetable, { patterns: Pattern[]; days: Map<string, Trip[]> }>();
function open(t: Timetable) {
  let p = plans.get(t);
  if (!p) {
    const paths = t.paths.map((x): Path => ({ line: x.line, sign: x.sign, stops: x.stops.map((i) => t.stations[i]) }));
    p = { patterns: t.runs.map(([path, ...gaps]) => { let m = 0; return { path: paths[path], at: [0, ...gaps.map((g) => (m += g) * UNIT)] }; }), days: new Map() };
    plans.set(t, p);
  }
  return p;
}

const unpack = (t: Timetable, key: string): Trip[] => (t.days[key] ?? []).flatMap(([run, ...starts]) => { let m = 0; return starts.map((s) => ({ run: open(t).patterns[run], start: (m += s) * UNIT })); });

/** Every train of a service day, in order of departure. A date with its own timetable replaces the usual one, line by line. */
export function tripsOn(n: Network, kind: DayKind, iso: string): Trip[] {
  const t = n.timetable, special = t.days[iso] ? iso : "", known = open(t).days, key = `${kind}:${special}`;
  const had = known.get(key);
  if (had) return had;
  const own = special ? unpack(t, iso) : [], changed = new Set(own.map((x) => x.run.path.line));
  const all = [...unpack(t, kind).filter((x) => !changed.has(x.run.path.line)), ...own].sort((a, b) => a.start - b.start);
  link(n, all);
  known.set(key, all);
  return all;
}

const WAITS = 3; // minutes a train may stand before it carries on under a new number
/** The timetable cuts a loop into laps. Join each to the next so a rider is not told to get off where nobody does. */
function link(n: Network, all: Trip[]) {
  const starts = new Map<string, Trip[]>();
  for (const x of all) { const k = `${x.run.path.line}:${x.run.path.stops[0]}`, a = starts.get(k); a ? a.push(x) : starts.set(k, [x]); }
  for (const x of all) {
    const { stops, line } = x.run.path, end = stops[stops.length - 1], done = x.start + x.run.at[x.run.at.length - 1];
    const on = starts.get(`${line}:${end}`)?.find((y) => !y.after && y.start >= done && y.start <= done + WAITS && y.run.path.stops[1] !== stops[stops.length - 2] && y.run.path.sign === x.run.path.sign && runsThrough(n, line, stops[stops.length - 2], end, y.run.path.stops[1]));
    if (on) { x.then = on; on.after = true; }
  }
}

/** The stations a train calls at after `i`, carrying on where it does, and stopping once it is back where it was. */
export function ahead(path: Path, i: number, then?: Path): string[] {
  const id = path.stops[i], all = [...path.stops.slice(i + 1), ...(then?.stops.slice(1) ?? [])], back = all.indexOf(id);
  return back < 0 ? all : all.slice(0, back + 1);
}

export type Departure = { line: string; at: number; path: string[]; sign?: string; trip: Trip; /** which stop of the trip this is */ stop: number };
const lists = new WeakMap<Trip[], Map<string, Departure[]>>();
/** Every train that leaves a station on a service day, in order. */
export function departures(n: Network, id: string, kind: DayKind, iso: string): Departure[] {
  const all = tripsOn(n, kind, iso), mine = lists.get(all) ?? new Map<string, Departure[]>();
  lists.set(all, mine);
  let out = mine.get(id);
  if (!out) {
    const found: Departure[] = [];
    for (const x of all) {
      const { path, at } = x.run;
      for (let i = path.stops.indexOf(id); i >= 0 && i < path.stops.length - 1; i = path.stops.indexOf(id, i + 1)) found.push({ line: path.line, at: x.start + at[i], path: ahead(path, i, x.then?.run.path), sign: path.sign, trip: x, stop: i });
    }
    mine.set(id, (out = found.sort((a, b) => a.at - b.at)));
  }
  return out;
}

/** The minute a clock shows at a time. Always rounded down: better on the platform early than late. */
export const minute = (at: number) => Math.floor(at + 1e-6);

/** Where one train calls after a station, and when it leaves each stop; at the last, when it gets in. */
export function calls(d: Departure): { id: string; at: number }[] {
  const { trip, stop } = d, on = trip.then;
  const times = [...trip.run.at.slice(stop + 1).map((m) => trip.start + m), ...(on ? on.run.at.slice(1).map((m) => on.start + m) : [])];
  return d.path.map((id, i) => ({ id, at: times[i] }));
}
