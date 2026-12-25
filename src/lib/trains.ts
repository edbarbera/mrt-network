import { isPeak, serviceMinutes, serviceNow, type CityTime } from "./clock";
import { edgeBetween, type Network } from "./network";
import type { DayKind } from "./services";

/**
 * Trains drawn from published headways and run times. This is an estimate of the timetable, not tracking,
 * and every surface that shows it says so.
 */
export type Run = { line: string; stations: string[]; edges: { index: number; reverse: boolean }[]; at: number[]; total: number; loop: boolean; first: number; last: number; phase: number; kind: DayKind };
export type Train = { id: string; line: string; to: string; edge: number; t: number; dwell: boolean; alpha: number };
const DWELL = 0.45; // minutes at the platform

export type ServiceNight = { kind: DayKind; late?: { minutes: number; not: string[] } };
export function makeRuns(n: Network, iso: string, { kind, late }: ServiceNight = { kind: "weekday" }): Run[] {
  const index = new Map(n.edges.map((e, i) => [e.key, i]));
  const runs: Run[] = [];
  for (const l of n.lines) for (const branch of l.branches) {
    const loop = branch[0] === branch[branch.length - 1];
    // Only the stretch that is open today.
    let part: string[] = [];
    const parts: string[][] = [];
    branch.forEach((id, i) => {
      if (i === 0) { part = [id]; return; }
      const e = edgeBetween(n, l.id, branch[i - 1], id);
      if (e && !e.future && e.openFrom <= iso) part.push(id);
      else { if (part.length > 1) parts.push(part); part = [id]; }
    });
    if (part.length > 1) parts.push(part);
    for (const p of parts) for (const stations of [p, [...p].reverse()]) {
      const at = [0], edges: Run["edges"] = [];
      for (let i = 1; i < stations.length; i++) {
        const e = edgeBetween(n, l.id, stations[i - 1], stations[i])!;
        edges.push({ index: index.get(e.key)!, reverse: e.from !== stations[i - 1] });
        at.push(at[i - 1] + e.minutes);
      }
      const { first, last } = hoursAt(n, stations[0], l.id, kind);
      let h = 0;
      for (const c of stations.join()) h = (h * 31 + c.charCodeAt(0)) % 997;
      runs.push({ line: l.id, stations, edges, at, total: at[at.length - 1], loop: loop && p.length === branch.length, first, last: last + (late && !late.not.includes(l.id) ? late.minutes : 0), phase: (h / 997) * 5, kind });
    }
  }
  return runs;
}

/** First and last departure from a terminus, or a plain default when none is published. */
function hoursAt(n: Network, station: string, line: string, kind: DayKind) {
  const rows = (n.ops.firstLast?.[station] ?? []).filter((r) => r.line === line);
  const f = rows.map((r) => r.first[kind]).filter(Boolean).map((x) => serviceMinutes(x!));
  const l = rows.map((r) => r.last[kind]).filter(Boolean).map((x) => serviceMinutes(x!));
  return { first: f.length ? Math.min(...f) : 335, last: l.length ? Math.max(...l) : 1425 };
}

export function trainsAt(n: Network, runs: Run[], time: CityTime): Train[] {
  const now = serviceNow(time), peak = isPeak(time) && runs[0]?.kind === "weekday", out: Train[] = [];
  runs.forEach((r, ri) => {
    const h = n.ops.headways.find((x) => x.line === r.line);
    const band = h ? (peak ? h.peak : h.offPeak) : [5, 6];
    const gap = Math.max(1.5, (band[0] + band[1]) / 2);
    const lastStart = Math.floor((now - r.phase) / gap) * gap + r.phase;
    for (let start = lastStart; now - start < r.total; start -= gap) {
      if (start < r.first || start > r.last) continue;
      const e = now - start;
      let i = 1;
      while (i < r.at.length - 1 && r.at[i] <= e) i++;
      const leg = r.at[i] - r.at[i - 1], moving = Math.max(0.2, leg - DWELL), into = e - r.at[i - 1] - DWELL;
      const raw = Math.min(1, Math.max(0, into / moving));
      const eased = raw * raw * (3 - 2 * raw);
      const edge = r.edges[i - 1];
      const alpha = r.loop ? 1 : Math.min(1, e / 0.5, (r.total - e) / 0.5);
      out.push({ id: `${ri}:${Math.round(start * 10)}`, line: r.line, to: r.stations[i], edge: edge.index, t: edge.reverse ? 1 - eased : eased, dwell: into <= 0, alpha });
    }
  });
  return out;
}

/** Is anything running, and if not, when does the first train leave? */
export function serviceState(runs: Run[], time: CityTime): { running: boolean; startsIn?: number } {
  const now = serviceNow(time);
  if (runs.some((r) => now >= r.first && now <= r.last + r.total)) return { running: true };
  const first = Math.min(...runs.map((r) => r.first));
  return { running: false, startsIn: Math.round(first - (now >= 1440 ? now - 1440 : now)) };
}
