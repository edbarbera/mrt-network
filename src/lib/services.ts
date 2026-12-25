import { serviceMinutes } from "./clock";
import { edgeBetween, type Network } from "./network";
import type { FirstLast } from "./types";

export type DayKind = "weekday" | "sat" | "sun";
/**
 * One row of the published timetable, turned into the stations its trains call at.
 * Everything about first and last trains is asked of `path`, never of the name on the front of the train.
 */
export type Service = { line: string; towards: string; path: string[]; first?: number; last?: number; /** the row was published for an earlier timetable */ old: boolean };

const KINDS: DayKind[] = ["weekday", "sat", "sun"];
const run = (n: Network, line: string, a: string, b: string) => edgeBetween(n, line, a, b)?.minutes ?? 0;

const area = (n: Network, ids: string[]) => ids.reduce((sum, id, i) => {
  const a = n.station.get(id)!, b = n.station.get(ids[(i + 1) % ids.length])!;
  return sum + (a.lng * b.lat - b.lng * a.lat);
}, 0);
/** Is the order the stations are listed in clockwise on a map? */
export const listedClockwise = (n: Network, ring: string[]) => area(n, ring) < 0;

const isLoop = (b: string[]) => b[0] === b[b.length - 1];
/** Every station after `id` going round in one direction, ending just before `id` again. */
const round = (ring: string[], id: string, dir: 1 | -1) => {
  const i = ring.indexOf(id);
  return ring.slice(1).map((_, k) => ring[(((i + dir * (k + 1)) % ring.length) + ring.length) % ring.length]);
};

const time = (r: FirstLast | undefined, which: "first" | "last") => r && KINDS.map((k) => r[which][k]).find(Boolean);
/**
 * A train that stops part-way round a loop could be going either way. The same train is due at the next
 * station a run time later, so the neighbours' timetables give the direction away. Undefined if they do not.
 */
function wayRound(n: Network, line: string, ring: string[], id: string, row: FirstLast): 1 | -1 | undefined {
  const at = (s: string, w: "first" | "last") => { const t = time(n.ops.firstLast[s]?.find((r) => r.line === line && r.towards === row.towards), w); return t ? serviceMinutes(t) : undefined; };
  const i = ring.indexOf(id), near = (d: number) => ring[(i + d + ring.length) % ring.length];
  const miss = (dir: 1 | -1) => {
    const out: number[] = [], next = near(dir), prev = near(-dir);
    for (const w of ["last", "first"] as const) {
      const here = at(id, w), a = next === row.towards ? undefined : at(next, w), b = at(prev, w);
      if (here === undefined) continue;
      if (a !== undefined) out.push(Math.abs(a - here - run(n, line, id, next)));
      if (b !== undefined) out.push(Math.abs(here - b - run(n, line, prev, id)));
    }
    return Math.min(Infinity, ...out);
  };
  const f = miss(1), b = miss(-1);
  if (Math.min(f, b) > 2 || Math.abs(f - b) < 0.75) return undefined;
  return f < b ? 1 : -1;
}

function pathsOf(n: Network, id: string, row: FirstLast): string[] | null {
  const branches = n.line.get(row.line)?.branches ?? [];
  const via = row.towards.match(/^Loop via (.+)$/)?.[1];
  if (via) {
    for (const b of branches) {
      if (!isLoop(b) || !b.includes(id)) continue;
      const order = [b, [...b].reverse()].find((x) => n.station.get(x[1])!.name === via);
      if (order) return order.slice(order.indexOf(id) + 1);
    }
    return null;
  }
  for (const b of branches) {
    if (isLoop(b)) continue;
    const i = b.indexOf(id), t = b.indexOf(row.towards);
    if (i >= 0 && t >= 0 && i !== t) return t > i ? b.slice(i + 1, t + 1) : b.slice(t, i).reverse();
  }
  const big = branches.find((b) => isLoop(b) && b.includes(id)) ?? branches.find(isLoop);
  if (!big) return null;
  const ring = big.slice(0, -1);
  if (ring.includes(id)) {
    if (row.towards === "Clockwise" || row.towards === "Anticlockwise") return round(ring, id, (row.towards === "Clockwise") === listedClockwise(n, ring) ? 1 : -1);
    if (!ring.includes(row.towards) || row.towards === id) return null;
    const dir = wayRound(n, row.line, ring, id, row);
    if (!dir) return null;
    const all = round(ring, id, dir);
    return all.slice(0, all.indexOf(row.towards) + 1);
  }
  // On a spur, heading for the ring: trains join it in the one direction they do not have to reverse for.
  const spur = branches.find((b) => !isLoop(b) && b.includes(id) && ring.includes(b[b.length - 1]));
  if (!spur || !ring.includes(row.towards)) return null;
  const join = spur[spur.length - 1], barred = n.line.get(row.line)!.apart?.[join]?.flat() ?? [], i = ring.indexOf(join);
  const dir = barred.includes(ring[(i + 1) % ring.length]) ? -1 : 1, all = [join, ...round(ring, join, dir)];
  return [...spur.slice(spur.indexOf(id) + 1, -1), ...all.slice(0, all.indexOf(row.towards) + 1)];
}

const memo = new WeakMap<Network, Map<string, Map<string, Service[]>>>();
export function services(n: Network, kind: DayKind, iso: string): Map<string, Service[]> {
  const mine = memo.get(n) ?? new Map<string, Map<string, Service[]>>();
  memo.set(n, mine);
  const known = mine.get(`${kind}:${iso}`);
  if (known) return known;
  const out = new Map<string, Service[]>();
  for (const [id, rows] of Object.entries(n.ops.firstLast)) for (const r of rows) {
    const path = pathsOf(n, id, r);
    if (!path?.length) continue;
    const f = r.first[kind], l = r.last[kind];
    if (!f && !l) continue;
    out.set(id, [...(out.get(id) ?? []), { line: r.line, towards: r.towards, path, first: f ? serviceMinutes(f) : undefined, last: l ? serviceMinutes(l) : undefined, old: !!r.validTo && r.validTo < iso }]);
  }
  // Where a loop or spur begins, signs give one time for the whole loop. The first stop along says when each way left.
  for (const l of n.lines) for (const [hub, groups] of Object.entries(l.apart ?? {})) for (const next of new Set(groups.flat())) {
    const minutes = run(n, l.id, hub, next);
    for (const s of out.get(next) ?? []) {
      if (s.line !== l.id || s.path[0] === hub) continue;
      if ((out.get(hub) ?? []).some((x) => x.line === l.id && x.path[0] === next && x.last !== undefined)) continue;
      if (s.path.includes(hub) && s.path.indexOf(hub) < s.path.length - 1) continue;
      out.set(hub, [...(out.get(hub) ?? []), { ...s, path: [next, ...s.path], first: s.first && Math.floor(s.first - minutes), last: s.last && Math.floor(s.last - minutes) }]);
    }
  }
  mine.set(`${kind}:${iso}`, out);
  return out;
}
