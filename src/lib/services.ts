import { isOpen, type Network } from "./network";
import { ahead, tripsOn, type DayKind, type Path } from "./timetable";

export type { DayKind };
/**
 * All the trains from one station that go the same way as far as the same place: when the first and the last of them leave.
 * Everything about first and last trains is asked of `path`, never of the name on the front of the train.
 */
export type Service = { line: string; path: string[]; sign?: string; first: number; last: number };

const memo = new WeakMap<object, Map<string, Service[]>>();
export function services(n: Network, kind: DayKind, iso: string): Map<string, Service[]> {
  const trips = tripsOn(n, kind, iso), known = memo.get(trips);
  if (known) return known;
  // Trains that run alike differ only in when, so look at each way of running once.
  const alike = new Map<Path, Map<Path | undefined, [number, number][]>>();
  for (const { run, start, then } of trips) {
    const next = then?.run.path, mine = alike.get(run.path) ?? new Map<Path | undefined, [number, number][]>();
    alike.set(run.path, mine);
    let span = mine.get(next);
    if (!span) mine.set(next, (span = run.path.stops.slice(1).map((): [number, number] => [Infinity, -Infinity])));
    span.forEach((s, i) => { const t = start + run.at[i]; if (t < s[0]) s[0] = t; if (t > s[1]) s[1] = t; });
  }
  const found = new Map<string, Map<string, Service>>();
  for (const [path, nexts] of alike) for (const [next, span] of nexts) span.forEach(([first, last], i) => {
    const way = ahead(path, i, next), id = path.stops[i], key = `${path.line}|${way}`, mine = found.get(id) ?? new Map<string, Service>(), had = mine.get(key);
    found.set(id, mine);
    if (had) { had.first = Math.min(had.first, first); had.last = Math.max(had.last, last); } else mine.set(key, { line: path.line, path: way, sign: path.sign, first, last });
  });
  const out = new Map<string, Service[]>();
  for (const [id, mine] of found) {
    const all = [...mine.values()].map((s) => ({ ...s, first: Math.floor(s.first), last: Math.floor(s.last) }));
    // A train that stops short adds nothing when one that goes further runs both as early and as late.
    out.set(id, all.filter((s) => !all.some((x) => x !== s && x.line === s.line && x.path.length > s.path.length && x.first <= s.first && x.last >= s.last && s.path.every((p, i) => x.path[i] === p))));
  }
  memo.set(trips, out);
  return out;
}

/** Where a train is heading, as a reader would look for it on the platform today. */
export function heading(n: Network, id: string, s: { line: string; path: string[]; sign?: string }, asOf: string): string {
  const end = [...s.path].reverse().find((x) => isOpen(n.station.get(x)!, asOf)) ?? s.path[s.path.length - 1];
  if (end === id) return s.sign ? `${s.sign}, all the way round` : `Loop via ${n.station.get(s.path[0])!.name}`;
  return n.station.get(end)!.name;
}

/** One way off the platform: the furthest that trains still go at the end of the night, then those that leave later but stop short, or that go further but finish earlier. */
export type Way = { line: string; next: string; label: string; /** the direction as signs give it, for a list of trains that do not all go equally far */ board: string; full: number; first: number; main: Service; rest: { label: string; service: Service }[] };
const EVENING = 240, LATE = 120; // minutes before the final train within which the furthest one counts as the usual last train
export function waysFrom(n: Network, id: string, kind: DayKind, iso: string, asOf: string): Way[] {
  const groups = new Map<string, Service[]>();
  for (const s of services(n, kind, iso).get(id) ?? []) if (isOpen(n.station.get(s.path[0])!, asOf)) groups.set(`${s.line}:${s.path[0]}`, [...(groups.get(`${s.line}:${s.path[0]}`) ?? []), s]);
  const ways = [...groups.values()].map((all): Way => {
    const final = Math.max(...all.map((s) => s.last)), main = all.filter((s) => s.last >= final - LATE).sort((a, b) => b.path.length - a.path.length)[0], label = heading(n, id, main, asOf);
    const rest = new Map<string, Service>();
    for (const s of all) { const to = heading(n, id, s, asOf), had = rest.get(to); if (to !== label && (s.last > main.last || (s.path.length > main.path.length && s.last > main.last - EVENING)) && (!had || s.last > had.last)) rest.set(to, s); }
    const lap = all.find((s) => s.sign && s.path[s.path.length - 1] === id);
    return { line: main.line, next: main.path[0], label, board: lap?.sign ?? label, full: lap ? lap.path.length - 1 : main.path.length, first: Math.min(...all.map((s) => s.first)), main, rest: [...rest].map(([label, service]) => ({ label, service })).sort((a, b) => a.service.last - b.service.last) };
  });
  // Both ways round a loop can end at the same place.
  for (const w of ways) if (ways.some((x) => x !== w && x.line === w.line && x.main.path[x.main.path.length - 1] === w.main.path[w.main.path.length - 1]) && w.main.path.length > 1 && !w.label.includes(" via ") && !w.main.sign) w.label = w.board = `${w.label} via ${n.station.get(w.next)!.name}`;
  const order = n.lines.map((l) => l.id);
  return ways.sort((a, b) => order.indexOf(a.line) - order.indexOf(b.line) || a.label.localeCompare(b.label));
}
