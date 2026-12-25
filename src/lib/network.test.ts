import { describe, expect, it } from "vitest";
import { cities } from "@/cities";
import { data } from "@/cities/sg/data";
import { diagramPositions } from "@/engine/diagram";
import { makeLayouts } from "@/engine/layouts";
import { cityTime } from "./clock";
import { clockOf, firstAlong, lastAlong, lastDeparture, latestTrip, serviceDay } from "./lastTrain";
import { buildNetwork, edgeBetween, fuzzyDate, isOpen, networkDate, openDate, stopOn } from "./network";
import { fareCents, findRoute, minutesFrom } from "./router";
import { services } from "./services";
import { makeRuns, trainsAt } from "./trains";

const n = buildNetwork(data), iso = "2026-12-25", route = (a: string, b: string, o = {}) => findRoute(n, a, b, { iso, ...o })!;
const at = (s: string) => cityTime(new Date(s), "Asia/Singapore");

describe("network", () => {
  it("reaches every open station from every line", () => {
    const m = minutesFrom(n, "city-hall", iso), open = n.stations.filter((s) => isOpen(s, iso));
    expect(open.filter((s) => !m.has(s.id)).map((s) => s.id)).toEqual([]);
    expect(open.length).toBe(184);
    expect(Math.max(...m.values())).toBeLessThan(100);
  });
  it("opens stations on their day, not before", () => {
    expect(findRoute(n, "bayshore", "sungei-bedok", { iso })).toBeNull();
    expect(findRoute(n, "bayshore", "sungei-bedok", { iso: "2026-12-26" })?.stops).toBe(2);
    expect(findRoute(n, "expo", "bayshore", { iso: "2026-12-26" })?.changes).toBe(1);
  });
  it("draws no gap where trains ran past a shut station, and keeps the real ones", () => {
    // Neighbouring open stations of a branch with unused track between them, as "line from to", on the days anything opened.
    const days = [...new Set(n.stations.flatMap((s) => s.stops.flatMap((x) => x.opened ?? [])))].sort(), gaps = new Map<string, string[]>();
    for (const d of days) for (const l of n.lines) for (const b of l.branches) {
      let last = -1;
      b.forEach((id, i) => {
        if (openDate(stopOn(n.station.get(id)!, l.id)) > d) return;
        if (last >= 0) for (let k = last + 1; k <= i; k++) if (edgeBetween(n, l.id, b[k - 1], b[k])!.trackFrom > d) { const g = `${l.id} ${b[last]} ${id}`; gaps.set(g, [...(gaps.get(g) ?? []), d]); break; }
        last = i;
      });
    }
    expect([...gaps].map(([g, on]) => `${g} ${on[0]} ${on.at(-1)}`)).toEqual([
      "NSL choa-chu-kang yishun 1990-03-10 1990-07-06", // until the Woodlands extension
      "SKL sengkang sengkang 2003-01-18 2003-06-20", // west loop not running yet
      "PGL punggol punggol 2005-01-29 2013-12-22", // the same
      "CCL marymount promenade 2010-04-17 2011-06-20",
      "CCL harbourfront promenade 2011-10-08 2011-10-08",
      "CCL harbourfront marina-bay 2012-01-14 2025-02-28", // until the circle closed
    ]);
  });
  it("still keeps riders out of a station until it opens", () => {
    const iso = "2010-01-01", e = edgeBetween(n, "NEL", "potong-pasir", "woodleigh")!;
    expect([e.trackFrom, e.openFrom]).toEqual(["2003-06-20", "2011-06-20"]);
    expect(isOpen(n.station.get("woodleigh")!, iso)).toBe(false);
    expect(findRoute(n, "potong-pasir", "woodleigh", { iso })).toBeNull();
    for (const x of n.edges) expect(x.trackFrom <= x.openFrom, x.key).toBe(true);
  });
  it("keeps a noon opening shut in the morning", () => {
    const { opensAt } = cities.sg;
    expect([networkDate("2026-12-26", 719, opensAt), networkDate("2026-12-26", 720, opensAt), networkDate("2026-12-27", 0, opensAt)]).toEqual(["2026-12-25", "2026-12-26", "2026-12-27"]);
  });
  it("orders vague announcements", () => {
    expect([fuzzyDate("mid-2030s"), fuzzyDate("2028"), fuzzyDate("late 2030s"), fuzzyDate("2027-02")]).toEqual(["2035-12-31", "2028-12-31", "2039-12-31", "2027-02-28"]);
  });
});

describe("routes", () => {
  it("uses the closed Circle Line", () => expect(route("harbourfront", "marina-bay").legs.map((l) => l.line)).toEqual(["CCL"]));
  it("goes straight when a line does", () => expect(route("jurong-east", "raffles-place").changes).toBe(0));
  it("adds up", () => {
    const r = route("changi-airport", "bayfront");
    expect(r.minutes).toBeCloseTo(r.ride + r.walk + r.wait, 5);
    expect(r.legs[0].stations[0]).toBe("changi-airport");
    expect(r.legs.at(-1)!.stations.at(-1)).toBe("bayfront");
    r.legs.slice(1).forEach((l, i) => expect(l.stations[0]).toBe(r.legs[i].stations.at(-1)));
  });
  it("changes where trains do not run through", () => {
    expect(route("dhoby-ghaut", "bayfront").changes).toBe(1);
    expect(route("dhoby-ghaut", "bayfront", { fewerChanges: true }).changes).toBe(1);
    expect(route("esplanade", "stadium").changes).toBe(0);
    expect(route("compassvale", "cheng-lim").legs.map((l) => l.stations.at(-1))).toEqual(["sengkang", "cheng-lim"]);
    expect(route("cove", "sam-kee").changes).toBe(1);
    expect(route("choa-chu-kang", "petir").changes).toBe(0);
    expect(route("bayfront", "stadium").changes).toBe(0);
  });
  it("names the last station open that day on the sign", () => {
    expect(route("ubi", "bedok-north").legs[0].towards).toBe("expo");
    expect(route("ubi", "bedok-north", { iso: "2026-12-26" }).legs[0].towards).toBe("sungei-bedok");
    expect(route("orchard", "maxwell").legs[0].towards).toBe("bayshore");
    expect(route("orchard", "napier").legs[0].towards).toBe("woodlands-north");
  });
  it("can leave a line out, and can prefer fewer changes", () => {
    expect(route("bishan", "city-hall", { avoid: new Set(["NSL"]) }).legs.some((l) => l.line === "NSL")).toBe(false);
    for (const [a, b] of [["tampines", "orchard"], ["punggol", "changi-airport"], ["botanic-gardens", "bugis"]]) expect(route(a, b, { fewerChanges: true }).changes).toBeLessThanOrEqual(route(a, b).changes);
  });
  it("charges the table in force on the day", () => {
    expect(fareCents(n, 1, "2026-12-26")).toBe(140);
    expect(fareCents(n, 1, "2026-12-25")).toBeLessThan(140);
    expect(fareCents(n, 500, iso)).toBeGreaterThan(200);
  });
});

describe("last trains", () => {
  it("counts the small hours as the night before, and holidays as Sundays", () => {
    expect(serviceDay(at("2026-12-23T00:30:00+08:00"), cities.sg)).toEqual({ iso: "2026-12-22", kind: "weekday" });
    expect(serviceDay(at("2026-12-25T12:00:00+08:00"), cities.sg).kind).toBe("sun");
    expect(serviceDay(at("2026-12-26T12:00:00+08:00"), cities.sg).kind).toBe("sat");
  });
  const day = "2026-12-22", last = (a: string, b: string, when = day) => { const x = lastDeparture(n, route(a, b, { iso: when }), "weekday", when); return x && clockOf(x.at); };
  it("knows which stations every published row serves", () => {
    const known = services(n, "weekday", day), lost: string[] = [];
    for (const [id, rows] of Object.entries(n.ops.firstLast)) for (const r of rows) {
      if (/last connection|East Loop|West Loop/.test(r.towards) || !(r.first.weekday || r.last.weekday)) continue;
      if (!known.get(id)?.some((s) => s.line === r.line && s.towards === r.towards)) lost.push(`${id} ${r.line} ${r.towards}`);
    }
    expect(lost).toEqual([]);
    for (const [id, list] of known) for (const s of list) [id, ...s.path].forEach((x, i, all) => { if (i) expect(n.edge.has(`${s.line}:${all[i - 1]}:${x}`) || n.edge.has(`${s.line}:${x}:${all[i - 1]}`), `${id} ${s.towards}`).toBe(true); });
  });
  it("matches the published time on a direct trip, ignoring trains that stop short", () => {
    expect(last("bishan", "marina-south-pier")).toBe("23:37");
    expect(last("bishan", "toa-payoh")).toBe("00:15");
  });
  it("counts part-way trains round the Circle Line, in the direction they go", () => {
    expect(last("promenade", "paya-lebar")).toBe("00:14");
    expect(clockOf(lastAlong(n, "CCL", ["bishan", "lorong-chuan", "serangoon"], "weekday", day)!.at)).toBe("00:35");
    expect(clockOf(lastAlong(n, "CCL", ["bishan", "marymount", "caldecott"], "weekday", day)!.at)).toBe("00:34");
  });
  it("finds the way that still runs when the quickest has stopped", () => {
    const quick = lastDeparture(n, route("springleaf", "ang-mo-kio", { iso: day }), "weekday", day)!, late = latestTrip(n, "springleaf", "ang-mo-kio", "weekday", day)!;
    expect(late.last.at).toBeGreaterThan(quick.at + 10);
    expect(late.route.legs[0].stations[0]).toBe("springleaf");
    expect(late.route.legs.at(-1)!.stations.at(-1)).toBe("ang-mo-kio");
    // What it promises holds when each leg is checked on its own.
    expect(lastDeparture(n, late.route, "weekday", day)!.at).toBeGreaterThanOrEqual(late.last.at);
  });
  it("never calls a trip over while the quickest way still runs", () => {
    const open = n.stations.filter((s) => isOpen(s, day)).map((s) => s.id);
    for (let i = 0; i < 160; i++) {
      const a = open[(i * 37) % open.length], b = open[(i * 101 + 5) % open.length];
      if (a === b) continue;
      const q = lastDeparture(n, route(a, b, { iso: day }), "weekday", day), l = latestTrip(n, a, b, "weekday", day);
      if (q) expect(l!.last.at, `${a} ${b}`).toBeGreaterThanOrEqual(q.at);
    }
  });
  it("keeps the old timetable after a line grows, and says so", () => {
    const r = findRoute(n, "ubi", "bedok-north", { iso: "2026-12-28" })!, x = lastDeparture(n, r, "weekday", "2026-12-28")!;
    expect(x.old).toBe(true);
    expect(lastDeparture(n, r, "weekday", day)!.old).toBe(false);
  });
  it("reads LRT loops", () => {
    expect(last("fernvale", "sengkang")).not.toBeNull();
    expect(last("sengkang", "bakau")).not.toBeNull();
    expect(last("damai", "punggol")).not.toBeNull();
  });
  it("gives the first train for the direction asked", () => {
    expect(clockOf(firstAlong(n, "DTL", ["upper-changi", "expo"], "sun", day)!)).toBe("06:41");
    expect(clockOf(firstAlong(n, "DTL", ["upper-changi", "tampines-east"], "sun", day)!)).toBe("05:56");
  });
  it("is limited by the tightest connection", () => {
    const r = route("tampines", "harbourfront"), all = lastDeparture(n, r, "weekday", day)!;
    expect(all.at).toBeLessThanOrEqual(lastDeparture(n, { ...r, legs: [r.legs[0]] }, "weekday", day)!.at);
  });
});

describe("trains", () => {
  const runs = makeRuns(n, iso);
  it("runs by day and rests at night", () => {
    expect(trainsAt(n, runs, at("2026-12-23T12:00:00+08:00")).length).toBeGreaterThan(80);
    expect(trainsAt(n, runs, at("2026-12-23T03:30:00+08:00")).length).toBe(0);
  });
  it("has no rush hour on a holiday, and runs on when a late night is announced", () => {
    const rush = at("2026-12-25T08:15:00+08:00"), late = at("2027-01-01T01:45:00+08:00");
    expect(trainsAt(n, makeRuns(n, iso, { kind: "sun" }), rush).length).toBeLessThan(trainsAt(n, runs, rush).length);
    expect(trainsAt(n, makeRuns(n, "2026-12-31", { kind: "weekday", late: cities.sg.lateNights["2026-12-31"] }), late).length).toBeGreaterThan(20);
    expect(trainsAt(n, makeRuns(n, "2026-12-31"), late).length).toBeLessThan(5);
  });
  it("keeps every train on its edge", () => {
    for (const t of trainsAt(n, runs, at("2026-12-23T08:15:00+08:00"))) { expect(t.t).toBeGreaterThanOrEqual(0); expect(t.t).toBeLessThanOrEqual(1); expect(n.edges[t.edge]).toBeDefined(); }
  });
});

describe("layouts", () => {
  const l = makeLayouts(n, data.diagram, data.land);
  it("gives every view the same shape so any can become any other", () => {
    const all = [l.fixed.island, l.fixed.loop, l.fixed.depth, l.minutes("bishan", iso)];
    for (const k of ["stations", "edges", "land"] as const) expect(new Set(all.map((x) => x[k].length)).size).toBe(1);
    for (const x of all) expect([...x.stations, ...x.edges, ...x.land].every(Number.isFinite)).toBe(true);
  });
  it("starts and ends every edge at its stations", () => {
    for (const v of ["island", "loop"] as const) n.edges.forEach((e, i) => {
      const a = l.index.get(e.from)!, x = l.fixed[v];
      expect(Math.hypot(x.stations[a * 3] - x.edges[i * 42], x.stations[a * 3 + 1] - x.edges[i * 42 + 1]), `${v} ${e.key}`).toBeLessThan(5.5);
    });
  });
  it("sets thirty Circle Line stations twelve degrees apart", () => {
    const pos = diagramPositions(n, data.diagram), ring = n.line.get("CCL")!.branches.find((b) => b[0] === b.at(-1))!.slice(0, -1);
    expect(ring.length).toBe(30);
    for (const id of ring) expect(Math.hypot(...pos.get(id)!)).toBeCloseTo(100, 5);
  });
});
