import { describe, expect, it } from "vitest";
import { cities } from "@/cities";
import { data } from "@/cities/sg/data";
import { diagramPositions } from "@/engine/diagram";
import { makeLayouts } from "@/engine/layouts";
import { cityTime } from "./clock";
import { clockOf, firstAlong, lastAlong, lastDeparture, latestTrip, serviceDay } from "./lastTrain";
import { buildNetwork, edgeBetween, fuzzyDate, isOpen, networkDate, openDate, stopOn } from "./network";
import { fareCents, findRoute, minutesFrom } from "./router";
import { services, waysFrom } from "./services";
import { daysToShow, sheetFor } from "./sheet";
import { calls, departures, tripsOn } from "./timetable";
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
  const day = "2026-12-29", last = (a: string, b: string, when = day) => { const x = lastDeparture(n, route(a, b, { iso: when }), "weekday", when); return x && clockOf(x.at); };
  it("follows real track, and never runs a station past itself", () => {
    for (const kind of ["weekday", "sat", "sun"] as const) for (const [id, list] of services(n, kind, day)) for (const s of list) {
      [id, ...s.path].forEach((x, i, all) => { if (i) expect(edgeBetween(n, s.line, all[i - 1], x), `${s.line} ${id} ${all[i - 1]} ${x}`).toBeDefined(); });
      expect(s.path.slice(0, -1)).not.toContain(id);
      expect(s.last).toBeGreaterThanOrEqual(s.first);
    }
  });
  it("covers every open station in both directions, new ones included", () => {
    for (const kind of ["weekday", "sat", "sun"] as const) for (const e of n.edges) if (!e.future) for (const [a, b] of [[e.from, e.to], [e.to, e.from]]) expect(services(n, kind, day).get(a)?.some((s) => s.line === e.line && s.path[0] === b), `${kind} ${e.line} ${a} ${b}`).toBe(true);
  });
  it("gives the last train on a direct trip, ignoring trains that stop short", () => {
    expect(last("bishan", "marina-south-pier")).toBe("23:34");
    expect(last("bishan", "toa-payoh")).toBe("00:16");
  });
  it("counts part-way trains round the Circle Line, in the direction they go", () => {
    expect(last("promenade", "paya-lebar")).toBe("00:14");
    expect(clockOf(lastAlong(n, "CCL", ["bishan", "lorong-chuan", "serangoon"], "weekday", day)!.at)).toBe("00:35");
    expect(clockOf(lastAlong(n, "CCL", ["bishan", "marymount", "caldecott"], "weekday", day)!.at)).toBe("00:35");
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
  it("names where trains go tonight, and lists those that stop short", () => {
    const ways = (id: string, when = day, kind: "weekday" | "sat" = "weekday") => waysFrom(n, id, kind, when, when).map((w) => `${w.line} ${w.label} ${clockOf(w.main.last)}`);
    expect(ways("orchard")).toContain("TEL Sungei Bedok 00:03");
    expect(ways("orchard", "2026-12-25", "sat")).toContain("TEL Bayshore 00:03"); // the same trains, before the doors open at noon
    expect(ways("dhoby-ghaut")).toContain("CCL Stadium 23:56");
    expect(ways("rumbia").every((x) => / via (Bakau|Compassvale) /.test(x))).toBe(true);
    expect(ways("bukit-panjang").filter((x) => x.startsWith("BPL"))).toEqual(["BPL Choa Chu Kang 23:56", "BPL Loop via Petir 23:43", "BPL Loop via Senja 23:41"]);
    expect(waysFrom(n, "bishan", "weekday", day, day).find((w) => w.next === "braddell")!.rest.map((r) => `${r.label} ${clockOf(r.service.last)}`)).toContain("Toa Payoh 00:16");
  });
  it("lists the next trains in order, carrying on round the Circle Line", () => {
    const all = departures(n, "bishan", "weekday", day);
    expect(all.length).toBeGreaterThan(900);
    all.forEach((d, i) => { if (i) expect(d.at).toBeGreaterThanOrEqual(all[i - 1].at); });
    const noon = all.filter((d) => d.line === "CCL" && d.at > 720 && d.at < 780 && d.path[0] === "marymount");
    expect(noon.length).toBeGreaterThan(9);
    expect(noon.filter((d) => d.path.at(-1) === "bishan" && d.path.length === 30).length).toBeGreaterThan(noon.length / 2);
  });
  it("uses the special timetable of a date for the lines it names, and the usual one for the rest", () => {
    const own = data.timetable, r = own.runs.findIndex(([p]) => own.paths[p].line === "NEL"), special = buildNetwork({ ...data, timetable: { ...own, days: { ...own.days, "2026-12-31": [[r, 9000, 60]] } } });
    const trips = tripsOn(special, "weekday", "2026-12-31"), count = (l: string, t = trips) => t.filter((x) => x.run.path.line === l).length;
    expect(count("NEL")).toBe(2);
    expect(count("NSL")).toBe(count("NSL", tripsOn(n, "weekday", day)));
    expect(tripsOn(special, "weekday", "2027-01-04").length).toBe(tripsOn(n, "weekday", day).length);
  });
  it("puts every train of every station on the full timetable once, with its stops in order", () => {
    for (const d of daysToShow(data.timetable, cities.sg, { iso: day, kind: "weekday" })) for (const s of n.stations.filter((x) => isOpen(x, day))) {
      const all = departures(n, s.id, d.kind, d.iso).filter((x) => isOpen(n.station.get(x.path[0])!, day)), sheets = waysFrom(n, s.id, d.kind, d.iso, day).map((w) => ({ w, s: sheetFor(n, s.id, w, d, day) }));
      const shown = sheets.flatMap((x) => x.s.hours.flatMap((h) => { expect(h.trains.every((t) => Math.floor(t.at / 60) === h.hour)).toBe(true); return h.trains.map((t) => t.train); }));
      expect(new Set(shown).size, s.id).toBe(all.length);
      expect(shown.length, s.id).toBe(all.length);
      for (const x of sheets) {
        expect(x.s.hours.map((h) => h.hour)).toEqual([...new Set(x.s.hours.map((h) => h.hour))].sort((a, b) => a - b));
        expect(Math.max(...x.s.hours.flatMap((h) => h.trains.filter((t) => t.train.path.length === x.w.main.path.length).map((t) => t.at)))).toBeGreaterThanOrEqual(x.w.main.last);
      }
      const late = shown.find((t) => { const c = calls(t); return c.length !== t.path.length || c.some((y, i) => !(y.at >= (i ? c[i - 1].at : t.at))); });
      expect(late, s.id).toBeUndefined();
    }
  });
  it("offers the usual three days, plus dates to come with special hours", () => {
    const show = (t: typeof data.timetable, iso: string, kind: "weekday" | "sun") => daysToShow(t, cities.sg, { iso, kind }).map((d) => `${d.key} ${d.iso} ${d.today}`);
    expect(show(data.timetable, "2026-12-28", "weekday")).toEqual(["weekday 2026-12-28 true", "sat 2027-01-02 false", "sun 2027-01-01 false"]);
    const own = { ...data.timetable, days: { ...data.timetable.days, "2026-12-31": [], "2026-12-01": [] } };
    expect(show(own, "2026-12-31", "weekday")).toEqual(["2026-12-31 2026-12-31 true", "weekday 2027-01-04 false", "sat 2027-01-02 false", "sun 2027-01-01 false"]);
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
  it("turns trains back before a station that has not opened", () => {
    const reach = (when: string) => new Set(makeRuns(n, when, { kind: "sat", iso: "2026-12-26" }).flatMap((r) => r.track.stations));
    expect(reach("2026-12-25").has("sungei-bedok")).toBe(false);
    expect(reach("2026-12-25").has("bayshore")).toBe(true);
    expect(reach("2026-12-26").has("sungei-bedok")).toBe(true);
  });
  it("carries a train on round the loop without it blinking out", () => {
    const laps = runs.filter((r) => r.line === "CCL" && r.on !== undefined);
    expect(laps.length).toBeGreaterThan(400);
    for (const r of laps) expect(r.on! - r.end).toBeLessThanOrEqual(3);
  });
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
