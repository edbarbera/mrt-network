import type { CityMeta } from "@/cities";
import { serviceNow, type CityTime } from "./clock";
import { edgeBetween, type Network } from "./network";
import { assemble, changeMinutes, type Route } from "./router";
import { services, type DayKind, type Service } from "./services";

export type { DayKind };
/** The service day a moment belongs to: 12.30am on Saturday is still Friday's last trains. */
export function serviceDay(t: CityTime, meta: Pick<CityMeta, "holidays">): { iso: string; kind: DayKind } {
  const d = new Date(`${t.iso}T00:00:00Z`);
  if (t.minutes < 240) d.setUTCDate(d.getUTCDate() - 1);
  const iso = d.toISOString().slice(0, 10), w = d.getUTCDay();
  return { iso, kind: w === 0 || meta.holidays.includes(iso) ? "sun" : w === 6 ? "sat" : "weekday" };
}

export type Last = { at: number; /** minutes lost changing trains part-way along a leg */ lost?: number };
const GRACE = 1; // a minute in hand at every change
const later = (a: Last | null, b: Last | null) => (!a ? b : !b ? a : b.at > a.at ? b : a);
const ride = (n: Network, line: string, ids: string[]) => ids.slice(1).reduce((t, id, i) => t + edgeBetween(n, line, ids[i], id)!.minutes, 0);
const rides = new WeakMap<Service, number[]>();
/** Minutes from boarding to each stop ahead. */
function rideTimes(n: Network, from: string, s: Service) {
  let out = rides.get(s);
  if (!out) { let gone = 0; rides.set(s, (out = s.path.map((id, i) => (gone += edgeBetween(n, s.line, i ? s.path[i - 1] : from, id)!.minutes)))); }
  return out;
}
/** How many stops of the way from `stations[0]` this train covers. */
const covers = (s: Service, stations: string[]) => { let k = 0; while (k < s.path.length && s.path[k] === stations[k + 1]) k++; return k; };

/** The last train along one leg. A train that stops part-way counts if a later one carries on from there. */
export function lastAlong(n: Network, line: string, stations: string[], kind: DayKind, iso: string): Last | null {
  let best: Last | null = null;
  for (const s of services(n, kind, iso).get(stations[0]) ?? []) {
    if (s.line !== line) continue;
    const k = covers(s, stations);
    if (k === stations.length - 1) best = later(best, { at: s.last });
    else if (k && k === s.path.length) {
      const on = lastAlong(n, line, stations.slice(k), kind, iso);
      if (on) best = later(best, { at: Math.min(s.last, on.at - ride(n, line, stations.slice(0, k + 1)) - changeMinutes(n, stations[k], line, line) - GRACE), lost: (on.lost ?? 0) + changeMinutes(n, stations[k], line, line) + GRACE });
    }
  }
  return best;
}

/** Latest minute you can board the first train and still make every change. Null if no train runs a leg that day. */
export function lastDeparture(n: Network, route: Route, kind: DayKind, iso: string): Last | null {
  let elapsed = 0, at = Infinity;
  for (let i = 0; i < route.legs.length; i++) {
    const leg = route.legs[i], last = lastAlong(n, leg.line, leg.stations, kind, iso);
    if (!last) return null;
    if (i) elapsed += changeMinutes(n, leg.stations[0], route.legs[i - 1].line, leg.line) + GRACE;
    at = Math.min(at, last.at - elapsed);
    elapsed += leg.minutes + (last.lost ?? 0);
  }
  return { at: Math.floor(at) };
}

/** First train that sets off the right way and goes as far as this leg does. */
export function firstAlong(n: Network, line: string, stations: string[], kind: DayKind, iso: string): number | null {
  const going = (services(n, kind, iso).get(stations[0]) ?? []).filter((s) => s.line === line && covers(s, stations));
  const whole = going.filter((s) => covers(s, stations) === stations.length - 1), use = whole.length ? whole : going;
  return use.length ? Math.min(...use.map((s) => s.first)) : null;
}

/**
 * The way that still works latest at night, which is often not the quickest one. Works backwards from
 * the destination: the latest you can stand on each platform and still get there on scheduled trains.
 */
export function latestTrip(n: Network, from: string, to: string, kind: DayKind, iso: string, avoid = new Set<string>()): { last: Last; route: Route } | null {
  type Best = Last & { path: string[]; next?: string };
  const all = services(n, kind, iso), best = new Map<string, Map<string, Best>>();
  for (let moved = true; moved;) {
    moved = false;
    for (const [a, list] of all) {
      if (a === to) continue;
      for (const s of list) {
        if (avoid.has(s.line)) continue;
        const minutes = rideTimes(n, a, s);
        for (let i = 0; i < s.path.length; i++) {
          const e = s.path[i], gone = minutes[i];
          if (e === a) break;
          let got: Best | null = e === to ? { at: s.last, path: s.path.slice(0, i + 1) } : null;
          if (!got) for (const [line, b] of best.get(e) ?? []) {
            const at = Math.min(s.last, b.at - gone - changeMinutes(n, e, s.line, line) - GRACE);
            if (!got || at > got.at) got = { at, path: s.path.slice(0, i + 1), next: line };
          }
          if (got) {
            const here = best.get(a) ?? new Map<string, Best>(), was = here.get(s.line);
            if (!was || got.at > was.at + 1e-6) { here.set(s.line, got); best.set(a, here); moved = true; }
          }
          if (e === to) break;
        }
      }
    }
  }
  const start = [...(best.get(from) ?? [])].sort((a, b) => b[1].at - a[1].at)[0];
  if (!start) return null;
  const parts: { line: string; stations: string[] }[] = [];
  for (let id = from, line: string | undefined = start[0]; line && id !== to;) {
    const b: Best = best.get(id)!.get(line)!;
    parts.push({ line, stations: [id, ...b.path] });
    id = b.path[b.path.length - 1]; line = b.next;
  }
  return { last: { at: Math.floor(start[1].at) }, route: assemble(n, parts, iso) };
}
export const clockOf = (m: number) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };
export const minutesLeft = (last: number, t: CityTime) => last - serviceNow(t);
export const duration = (m: number) => { const x = Math.max(0, Math.round(m)); return x >= 60 ? `${Math.floor(x / 60)} h ${x % 60} min` : `${x} min`; };
