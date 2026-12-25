import { edgeBetween, type Network } from "./network";

/**
 * Shortest time over (station, line) states, so changing line costs what it costs on foot.
 * Waiting is half the off-peak headway: the honest average for someone who turns up unplanned.
 */
export type Leg = { line: string; stations: string[]; minutes: number; towards: string; km: number };
export type Route = { legs: Leg[]; minutes: number; ride: number; walk: number; wait: number; changes: number; stops: number; km: number };
/** `came` is the station before, kept only where some trains do not run through. */
type Node = { id: string; line: string; came: string; cost: number; prev?: Node };

const DEFAULT_CHANGE = 4, SAME_LINE = 1;

export function changeMinutes(n: Network, station: string, from: string, to: string) {
  if (from === to) return SAME_LINE;
  const t = n.ops.transfers.find((x) => x.station === station && ((x.from === from && x.to === to) || (x.from === to && x.to === from)));
  return t?.minutes ?? DEFAULT_CHANGE;
}
export function waitMinutes(n: Network, line: string) {
  const h = n.ops.headways.find((x) => x.line === line);
  return h ? (h.offPeak[0] + h.offPeak[1]) / 4 : 2.5;
}

/** Does one train run a, at, b? On a loop with a terminus, or where a spur joins, it may not. */
export const runsThrough = (n: Network, line: string, a: string, at: string, b: string) =>
  !n.line.get(line)!.apart?.[at]?.some((g) => a !== b && g.includes(a) && g.includes(b));

export type Options = { iso: string; avoid?: Set<string>; fewerChanges?: boolean; closed?: Set<string> };

function explore(n: Network, origin: string, o: Options, target?: string) {
  const best = new Map<string, Node>();
  const settled = new Map<string, Node>();
  const heap: Node[] = [];
  const push = (x: Node) => {
    const k = `${x.id}|${x.line}|${x.came}`;
    const b = best.get(k);
    if (b && b.cost <= x.cost) return;
    best.set(k, x);
    let i = heap.push(x) - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p].cost <= heap[i].cost) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const l = i * 2 + 1, r = l + 1; let m = i;
        if (l < heap.length && heap[l].cost < heap[m].cost) m = l;
        if (r < heap.length && heap[r].cost < heap[m].cost) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
      }
    }
    return top;
  };
  const usable = (line: string) => !o.avoid?.has(line);
  const open = (id: string, line: string) => n.station.get(id)!.stops.some((s) => s.line === line && s.opened && s.opened <= o.iso);
  const boards = (id: string) => [...new Set((n.touching.get(id) ?? []).filter((e) => e.openFrom <= o.iso && !e.future && usable(e.line)).map((e) => e.line))];
  const penalty = o.fewerChanges ? 12 : 0;

  for (const line of boards(origin)) push({ id: origin, line, came: "", cost: waitMinutes(n, line) });
  while (heap.length) {
    const cur = pop();
    if (best.get(`${cur.id}|${cur.line}|${cur.came}`) !== cur) continue;
    if (!settled.has(cur.id)) settled.set(cur.id, cur);
    if (cur.id === target) return settled;
    for (const e of n.touching.get(cur.id) ?? []) {
      if (e.line !== cur.line || e.future || e.openFrom > o.iso) continue;
      if (o.closed?.has(e.key)) continue;
      const next = e.from === cur.id ? e.to : e.from;
      // Trains do not turn round at the next stop to save anyone a change.
      if (cur.prev?.id === next && cur.prev.line === cur.line) continue;
      if (cur.came && !runsThrough(n, cur.line, cur.came, cur.id, next)) continue;
      push({ id: next, line: cur.line, came: n.line.get(cur.line)!.apart?.[next] ? cur.id : "", cost: cur.cost + e.minutes, prev: cur });
    }
    // Off one train and onto another of the same line.
    if (cur.came) push({ id: cur.id, line: cur.line, came: "", cost: cur.cost + SAME_LINE + waitMinutes(n, cur.line) + penalty, prev: cur });
    for (const line of boards(cur.id)) {
      if (line === cur.line || !open(cur.id, line)) continue;
      push({ id: cur.id, line, came: "", cost: cur.cost + changeMinutes(n, cur.id, cur.line, line) + waitMinutes(n, line) + penalty, prev: cur });
    }
  }
  return settled;
}

/** Door-to-door minutes from one station to every other, including the first wait. */
export function minutesFrom(n: Network, origin: string, iso: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const [id, node] of explore(n, origin, { iso })) out.set(id, id === origin ? 0 : node.cost);
  return out;
}

export function findRoute(n: Network, from: string, to: string, o: Options): Route | null {
  if (from === to || !n.station.has(from) || !n.station.has(to)) return null;
  const end = explore(n, from, o, to).get(to);
  if (!end) return null;
  const chain: Node[] = [];
  for (let x: Node | undefined = end; x; x = x.prev) chain.unshift(x);
  const legs: { line: string; stations: string[] }[] = [{ line: chain[0].line, stations: [chain[0].id] }];
  for (let i = 1; i < chain.length; i++) {
    if (chain[i - 1].id === chain[i].id) legs.push({ line: chain[i].line, stations: [chain[i].id] });
    else legs[legs.length - 1].stations.push(chain[i].id);
  }
  return assemble(n, legs, o.iso);
}

/** Adds up a trip from the trains it takes. */
export function assemble(n: Network, parts: { line: string; stations: string[] }[], iso: string): Route {
  let ride = 0, walk = 0, wait = 0, dist = 0;
  const legs = parts.filter((p) => p.stations.length > 1).map(({ line, stations }, i, all): Leg => {
    let minutes = 0, far = 0;
    for (let k = 1; k < stations.length; k++) { const e = edgeBetween(n, line, stations[k - 1], stations[k])!; minutes += e.minutes; far += e.km; }
    if (i) walk += changeMinutes(n, stations[0], all[i - 1].line, line);
    wait += waitMinutes(n, line); ride += minutes; dist += far;
    return { line, stations, minutes, km: far, towards: terminusFor(n, line, stations, iso) };
  });
  return { legs, minutes: ride + walk + wait, ride, walk, wait, changes: legs.length - 1, stops: legs.reduce((s, l) => s + l.stations.length - 1, 0), km: dist };
}

/** What to look for on the platform sign: the last station open today in the direction of travel. */
function terminusFor(n: Network, line: string, stations: string[], iso: string) {
  const end = stations[stations.length - 1], l = n.line.get(line)!;
  const steps = (b: string[]) => [b, [...b].reverse()].find((o) => o.some((id, i) => id === stations[stations.length - 2] && o[i + 1] === end));
  for (const branch of l.branches) {
    const order = steps(branch);
    if (!order) continue;
    if (branch[0] !== branch[branch.length - 1]) {
      let i = order.lastIndexOf(end);
      while (i + 1 < order.length) { const e = edgeBetween(n, line, order[i], order[i + 1]); if (!e || e.future || e.openFrom > iso) break; i++; }
      return order[i];
    }
    if (l.apart?.[order[0]] && l.branches.length > 1 && !l.shuttle) return order[0];
    // On an endless loop, name the next big interchange instead: that is what helps on the platform.
    const ring = order.slice(0, -1), from = ring.indexOf(end);
    for (let k = 0; k < ring.length; k++) {
      const id = ring[(from + k) % ring.length];
      if (id !== stations[0] && n.station.get(id)!.stops.filter((s) => s.opened && s.opened <= iso).length > 1) return id;
    }
  }
  return end;
}

/** Adult card fare by distance. Null when the fare table is missing. */
export function fareCents(n: Network, km: number, iso: string): number | null {
  const next = n.ops.faresNext, t = (next && next.effective <= iso ? next : n.ops.fares)?.adultCard;
  if (!t?.length) return null;
  return (t.find((x) => km <= x.upToKm) ?? t[t.length - 1]).cents;
}
