import type { Alert, Crowd, Feed, LiftNotice, LiveAlerts, LiveCrowd, Station } from "../../lib/types";
import { cities } from "../../cities";
import { cityTime } from "../../lib/clock";
import { networkDate } from "../../lib/network";
import { cached, freshness, type Reading } from "../cache";

const BASE = "https://datamall2.mytransport.sg/ltaodataservice/";
const SOURCE = "LTA DataMall";
const MIN = 60_000;
const HOUR = 60 * MIN;

/** DataMall names some lines differently, and differently again between its own APIs. */
const LINE_IDS: Record<string, string> = { STL: "SKL", SLRT: "SKL", PTL: "PGL", PLRT: "PGL", CEL: "CCL" };
/** CEL is left out: LTA still answers for it, but with the last readings from before it joined CCL in July 2026. */
const CROWD_LINES = ["NSL", "EWL", "CGL", "NEL", "CCL", "DTL", "TEL", "BPL", "SLRT", "PLRT"];

/**
 * Codes for the same platforms. The Circle Line extension became part of the main line when stage 6 opened on
 * 12 July 2026: CE1 Bayfront is now CC34 and CE2 Marina Bay is now CC33. Either may appear in the feed.
 */
const SAME_CODE: [string, string][] = [
  ["CE1", "CC34"], ["CE2", "CC33"], ["STC", "NE16"], ["PTC", "NE17"], ["CG", "EW4"], ["CG0", "EW4"],
];

export class DataMallError extends Error {
  constructor(readonly status: number) {
    super(`LTA DataMall: HTTP ${status}`);
  }
}

type Index = {
  station(code: string): Station | undefined;
  line(code: string): string | undefined;
  /** When the platforms with this code opened. */
  opened(code: string): string | undefined;
  byName(name: string): Station | undefined;
};

const squash = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
const splitCodes = (text: string) => text.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);

export function indexStations(stations: Station[]): Index {
  const codes = new Map<string, { station: Station; line: string; opened?: string }>();
  for (const station of stations) for (const { code, line, opened } of station.stops) codes.set(code, { station, line, opened });
  for (const [a, b] of SAME_CODE) {
    const hit = codes.get(a) ?? codes.get(b);
    if (!hit) continue;
    if (!codes.has(a)) codes.set(a, hit);
    if (!codes.has(b)) codes.set(b, hit);
  }
  const names = new Map(stations.map((s) => [squash(s.name), s]));
  return {
    station: (code) => codes.get(code)?.station,
    line: (code) => codes.get(code)?.line,
    opened: (code) => codes.get(code)?.opened,
    byName: (name) => names.get(squash(name.replace(/\s+(MRT|LRT)?\s*station$/i, ""))),
  };
}

function unique<T>(items: T[]) {
  return [...new Set(items)];
}

/** "NE9,NE8" becomes station names; prose such as "Free bus service island wide" is passed through. */
function describe(text: unknown, index: Index): string | undefined {
  if (typeof text !== "string" || !text.trim()) return undefined;
  if (!/^[A-Z]{2,3}\d*([\s,;|]+[A-Z]{2,3}\d*)*$/.test(text.trim())) return text.trim();
  return text
    .split(";")
    .map((area) => {
      const stops = area.split(",").filter((s) => s.trim());
      return unique(stops.map((s) => splitCodes(s).flatMap((c) => index.station(c)?.name ?? [])[0] ?? s.trim())).join(", ");
    })
    .filter(Boolean)
    .join("; ");
}

/** CreatedDate is Singapore time without an offset. */
function singaporeTime(text: string): string | undefined {
  const t = Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(text) ? text : `${text.trim().replace(" ", "T")}+08:00`);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

export function parseAlerts(body: any, index: Index): LiveAlerts {
  const value = body?.value;
  const status = Number(value?.Status);
  if (status !== 1 && status !== 2) throw new Error("LTA DataMall: train status missing");

  const messages = [value.Message ?? []].flat()
    .flatMap((m: any) => {
      const at = typeof m?.CreatedDate === "string" ? singaporeTime(m.CreatedDate) : undefined;
      return typeof m?.Content === "string" && m.Content.trim() && at ? [{ text: m.Content.trim() as string, at }] : [];
    })
    .sort((a, b) => b.at.localeCompare(a.at));

  // Status 1 can still carry segments: trains are back but free buses run on.
  const segments = [value.AffectedSegments ?? []].flat() as any[];
  const alerts = segments.map((s): Alert => {
    const code = String(s.Line ?? "").trim();
    const codes = splitCodes(String(s.Stations ?? ""));
    const lines = unique(codes.map((c) => index.line(c)));
    // The Changi branch is reported under EWL; name it when only its stations are affected.
    const line = lines.length === 1 && lines[0] === "CGL" ? "CGL" : (LINE_IDS[code] ?? code);
    const about = messages.find((m) => code && new RegExp(`\\b${code.replace(/\W/g, "")}\\b`).test(m.text));
    const alert: Alert = {
      line,
      stations: unique(codes.flatMap((c) => index.station(c)?.id ?? [])),
      message: (about ?? (segments.length === 1 ? messages[0] : undefined))?.text
        ?? (status === 2 ? "Train service disrupted" : "Train service has resumed"),
    };
    const freeBus = describe(s.FreePublicBus, index);
    const shuttle = describe(s.FreeMRTShuttle, index);
    const towards = String(s.MRTShuttleDirection ?? "").trim();
    if (s.Direction) alert.direction = String(s.Direction).trim();
    if (freeBus) alert.freeBus = freeBus;
    if (shuttle) alert.shuttle = towards && !/^both$/i.test(towards) ? `${shuttle} (towards ${towards})` : shuttle;
    return alert;
  });
  return { normal: status === 1, alerts, messages };
}

type LineCrowd = { at?: number; levels: { station: string; level: Crowd }[] };
const LEVELS: Record<string, Crowd> = { l: "low", m: "moderate", h: "high" };
const RANK: Record<Crowd, number> = { low: 0, moderate: 1, high: 2 };

/** The date to judge openings by, at the moment of a reading. */
function dateOn(at: number) {
  const { iso, minutes } = cityTime(new Date(at), cities.sg!.timezone);
  return networkDate(iso, minutes, cities.sg!.opensAt);
}

/** LTA also sends readings, usually "h", for stations nobody can enter yet. Those are dropped. */
export function parseCrowd(body: any, index: Index): LineCrowd {
  if (!Array.isArray(body?.value)) throw new Error("LTA DataMall: crowd list missing");
  const starts = body.value.map((r: any) => Date.parse(r.StartTime)).filter(Number.isFinite) as number[];
  const at = starts.length ? Math.max(...starts) : undefined;
  const today = dateOn(at ?? Date.now());
  return {
    at,
    levels: body.value.flatMap((r: any) => {
      const level = LEVELS[String(r.CrowdLevel).trim().toLowerCase()];
      const code = splitCodes(String(r.Station ?? "")).find((c) => index.station(c));
      const station = code && index.station(code), opened = code && index.opened(code);
      return level && station && opened && opened <= today ? [{ station: station.id, level }] : [];
    }),
  };
}

export function parseLifts(body: any, index: Index): LiftNotice[] {
  if (!Array.isArray(body?.value)) throw new Error("LTA DataMall: lift list missing");
  return body.value.flatMap((r: any): LiftNotice[] => {
    const codes = splitCodes(String(r.StationCode ?? ""));
    const station = codes.flatMap((c) => index.station(c) ?? [])[0] ?? index.byName(String(r.StationName ?? ""));
    if (!station) return [];
    const reported = String(r.Line ?? "").trim();
    const line = codes.flatMap((c) => index.line(c) ?? [])[0] ?? LINE_IDS[reported] ?? reported;
    const said = [r.LiftDesc, r.LiftID].map((t) => String(t ?? "").trim()).find(Boolean) ?? "Lift under maintenance";
    // Some lines report in capitals: "EXIT D STREET LEVEL - CONCOURSE".
    const text = /[a-z]/.test(said) || !/\s/.test(said) ? said
      : said.toLowerCase().replace(/^./, (c) => c.toUpperCase()).replace(/\bexit ([a-z0-9]+)\b/gi, (m, x) => `${m.slice(0, 5)}${x.toUpperCase()}`);
    return [{ station: station.id, ...(line && { line }), text }];
  });
}

const accountKey = () => process.env.LTA_ACCOUNT_KEY?.trim();

async function fetchJson(path: string): Promise<any> {
  const res = await fetch(BASE + path, {
    headers: { AccountKey: accountKey() ?? "", accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new DataMallError(res.status);
  return res.json();
}

const off = { state: "off", source: SOURCE, message: "LTA feed not connected" } as const;

function failed(errors: unknown[]) {
  const rejected = errors.some((e) => e instanceof DataMallError && (e.status === 401 || e.status === 403));
  return {
    state: "error", source: SOURCE, message: rejected ? "LTA rejected the account key" : "LTA feed is not responding",
  } as const;
}

export function createDataMall(stations: Station[]) {
  const index = indexStations(stations);
  const alerts = cached(async () => parseAlerts(await fetchJson("TrainServiceAlerts"), index), { ttl: MIN, keep: 15 * MIN });
  const lifts = cached(async () => parseLifts(await fetchJson("v2/FacilitiesMaintenance"), index), { ttl: 10 * MIN, keep: 6 * HOUR });
  const crowd = CROWD_LINES.map((line) =>
    cached(async () => parseCrowd(await fetchJson(`PCDRealTime?TrainLine=${line}`), index), { ttl: 5 * MIN, keep: 30 * MIN }),
  );

  // Alerts and lift notices carry no publishing time, so they are dated by when they were fetched.
  function feed<T>(r: Reading<T>): Feed<T> {
    if (r.value === undefined || r.fetchedAt === undefined) return failed([r.error]);
    return { ...freshness([{ at: r.fetchedAt, stale: r.stale }]), source: SOURCE, data: r.value };
  }

  return {
    alerts: async (budgetMs: number): Promise<Feed<LiveAlerts>> => (accountKey() ? feed(await alerts.read(budgetMs)) : off),
    lifts: async (budgetMs: number): Promise<Feed<LiftNotice[]>> => (accountKey() ? feed(await lifts.read(budgetMs)) : off),
    async crowd(budgetMs: number): Promise<Feed<LiveCrowd>> {
      if (!accountKey()) return off;
      const lines = await Promise.all(crowd.map((c) => c.read(budgetMs)));
      const got = lines.flatMap((r, i) => {
        if (!r.value || !r.fetchedAt) return [];
        const at = r.value.at ?? r.fetchedAt;
        return [{ line: CROWD_LINES[i]!, value: r.value, at, stale: r.stale, old: Date.now() - at > 30 * MIN }];
      });
      if (!got.length) return failed(lines.map((r) => r.error));
      // One line stuck in the past is a gap in the feed. Only when every line is old is the whole feed old.
      const current = got.filter((r) => !r.old), used = current.length ? current : got;

      // An interchange is as crowded as its busiest line.
      const data: LiveCrowd = {};
      for (const { value } of used) {
        for (const { station, level } of value.levels) {
          const seen = data[station];
          if (!seen || RANK[level] > RANK[seen]) data[station] = level;
        }
      }
      const parts = used.map((r) => ({ at: r.at, stale: r.stale || r.old }));
      const missing = CROWD_LINES.filter((line) => !used.some((r) => r.line === line)).map((l) => LINE_IDS[l] ?? l);
      return {
        ...freshness(parts), source: SOURCE, data,
        ...(missing.length && { message: `No current reading: ${missing.join(", ")}` }),
      };
    },
    settled: async () => void (await Promise.all([alerts, lifts, ...crowd].map((c) => c.settled()))),
  };
}
