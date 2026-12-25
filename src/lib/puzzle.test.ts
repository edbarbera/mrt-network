import { describe, expect, test } from "vitest";
import lines from "../cities/sg/lines.json";
import ops from "../cities/sg/ops.json";
import shapes from "../cities/sg/shapes.json";
import stations from "../cities/sg/stations.json";
import { buildNetwork, isOpen } from "./network";
import { answerFor, bearingTo, bucketOf, compassOf, emptyRecord, EPOCH, hops, judge, puzzleNumber, readRecord, redact, REST_DAYS, shareText, tally } from "./puzzle";

const n = buildNetwork({ lines, stations, shapes, ops } as unknown as Parameters<typeof buildNetwork>[0]);
const iso = "2026-12-24";
const day = (k: number) => new Date(Date.parse(EPOCH) + k * 86400000).toISOString().slice(0, 10);

describe("the daily draw", () => {
  const year = Array.from({ length: 400 }, (_, k) => answerFor(n, day(k)));
  test("gives everyone the same open station", () => {
    expect(answerFor(n, day(37))).toBe(year[37]);
    year.forEach((id, k) => expect(isOpen(n.station.get(id)!, day(k))).toBe(true));
  });
  test("rests a station before using it again", () => {
    const last = new Map<string, number>();
    year.forEach((id, k) => { if (last.has(id)) expect(k - last.get(id)!).toBeGreaterThan(REST_DAYS); last.set(id, k); });
  });
  test("does not depend on the order of the data", () => {
    expect(answerFor({ stations: [...n.stations].reverse() }, day(200))).toBe(year[200]);
  });
  test("a station opening later leaves earlier answers alone", () => {
    const extra = { ...n.stations[0], id: "aaa-new", stops: [{ code: "ZZ1", line: "NSL", opened: day(100), level: "elevated" as const }] };
    const more = { stations: [...n.stations, extra] };
    for (const k of [0, 40, 99]) expect(answerFor(more, day(k))).toBe(year[k]);
  });
  test("survives a small city", () => {
    const few = { stations: n.stations.filter((s) => isOpen(s, EPOCH)).slice(0, 5) };
    const got = Array.from({ length: 10 }, (_, k) => answerFor(few, day(k)));
    expect(new Set(got.slice(0, 5)).size).toBe(5);
  });
  test("numbers start at one", () => { expect(puzzleNumber(EPOCH)).toBe(1); expect(puzzleNumber(day(9))).toBe(10); });
});

describe("judging a guess", () => {
  test("neighbours", () => expect(hops(n, "bishan", "braddell", iso)).toEqual({ stops: 1, changes: 0 }));
  test("counts stops on the shortest way and its changes", () => expect(hops(n, "ang-mo-kio", "marymount", iso)).toEqual({ stops: 2, changes: 1 }));
  test("is the same both ways", () => {
    const open = n.stations.filter((s) => isOpen(s, iso));
    for (let i = 0; i < open.length; i += 7) for (let j = 3; j < open.length; j += 11) expect(hops(n, open[i].id, open[j].id, iso)).toEqual(hops(n, open[j].id, open[i].id, iso));
  });
  test("every open station can reach every other", () => {
    for (const s of n.stations) if (isOpen(s, iso)) expect(hops(n, "tuas-link", s.id, iso)).not.toBeNull();
  });
  test("direction, shared line and closeness", () => {
    const c = judge(n, "jurong-east", "pasir-ris", iso);
    expect(c.shared).toEqual(["EWL"]); expect(c.compass).toBe("east"); expect(c.bucket).toBe(5);
    expect(judge(n, "bugis", "bugis", iso)).toMatchObject({ stops: 0, bucket: 0, compass: undefined });
  });
  test("compass", () => {
    expect(compassOf(bearingTo({ lat: 1.3, lng: 103.8 }, { lat: 1.4, lng: 103.8 }))).toBe("north");
    expect(compassOf(bearingTo({ lat: 1.3, lng: 103.8 }, { lat: 1.29, lng: 103.79 }))).toBe("south-west");
    expect(compassOf(359)).toBe("north");
  });
  test("buckets", () => expect([0, 1, 2, 3, 6, 10, 15].map(bucketOf)).toEqual([0, 1, 1, 2, 3, 4, 5]));
});

test("clues do not name the station", () => {
  const s = n.station.get("farrer-park")!;
  expect(redact("Named after R. J. Farrer. So is Farrer Road, near the park.", s)).toBe("Named after R. J. ____. So is ____ Road, near the ____.");
});

describe("memory", () => {
  test("ignores what it does not recognise", () => {
    for (const x of [null, 3, "x", {}, { v: 2, results: {} }]) expect(readRecord(x)).toBe(emptyRecord);
  });
  test("streaks", () => {
    const r = { [day(0)]: 3, [day(1)]: 0, [day(2)]: 2, [day(3)]: 6 };
    expect(tally(r, day(4))).toMatchObject({ played: 4, solved: 3, missed: 1, streak: 2, best: 2, spread: [0, 1, 1, 0, 0, 1] });
    expect(tally(r, day(5)).streak).toBe(0);
    expect(tally({ ...r, [day(4)]: 0 }, day(4)).streak).toBe(0);
  });
});

test("share text gives nothing away", () => {
  const answer = "bugis", clues = ["jurong-east", "city-hall", "bugis"].map((g) => judge(n, g, answer, iso));
  const text = shareText(iso, clues, 1);
  expect(text.split("\n")).toEqual(["Alight 24, 24 Dec: 3/6, 1 clue", expect.stringMatching(/^[■□]{5} \d+ stops$/), "■■■■□ 1 stop", "■■■■■ there"]);
  expect(text).not.toMatch(/bugis/i);
});
