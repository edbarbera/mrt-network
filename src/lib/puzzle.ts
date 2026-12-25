import { isOpen, openStops, type Network } from "./network";
import { formatDate } from "./clock";
import type { Station } from "./types";

/** The day puzzle no. 1 ran, in the city's own calendar. */
export const EPOCH = "2026-12-01";
export const MAX_GUESSES = 6;
/** A station rests this many days before it can be the answer again. */
export const REST_DAYS = 150;

const DAY = 86400000;
const dayOf = (iso: string) => Math.round((Date.parse(iso) - Date.parse(EPOCH)) / DAY);
const isoOf = (day: number) => new Date(Date.parse(EPOCH) + day * DAY).toISOString().slice(0, 10);
export const puzzleNumber = (iso: string) => Math.max(0, dayOf(iso)) + 1;

/** Small, well-mixed integer hash. The same everywhere, which is the whole point. */
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Replays every draw since day one, so new stations can join on their opening day without
 * disturbing answers already given, and nothing repeats while it rests.
 */
export function answerFor(n: Pick<Network, "stations">, iso: string): string {
  const last = Math.max(0, dayOf(iso));
  const all = n.stations.map((s) => ({ s, id: s.id })).sort((a, b) => (a.id < b.id ? -1 : 1));
  const drawn = new Map<string, number>();
  let id = "";
  for (let day = 0; day <= last; day++) {
    const date = isoOf(day);
    const open = all.filter((x) => isOpen(x.s, date));
    const rested = open.filter((x) => day - (drawn.get(x.id) ?? -Infinity) > REST_DAYS);
    // A city with fewer stations than rest days simply takes whichever has waited longest.
    const pool = rested.length ? rested : [open.reduce((a, b) => (drawn.get(a.id)! <= drawn.get(b.id)! ? a : b))];
    id = pool[hash(`alight ${date}`) % pool.length].id;
    drawn.set(id, day);
  }
  return id;
}

export type Clue = {
  id: string; stops: number; changes: number;
  /** Degrees clockwise from north, guess to answer. Undefined on the answer itself. */
  bearing?: number; compass?: string; shared: string[]; bucket: number;
};
const POINTS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
export function bearingTo(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180, x = (b.lng - a.lng) * Math.cos(((a.lat + b.lat) / 2) * rad), y = b.lat - a.lat;
  return ((Math.atan2(x, y) / rad) + 360) % 360;
}
export const compassOf = (deg: number) => POINTS[Math.round(deg / 45) % 8];

/** 0 is the answer, 5 is the far end of the island. */
export const bucketOf = (stops: number) => (stops === 0 ? 0 : stops <= 2 ? 1 : stops <= 5 ? 2 : stops <= 9 ? 3 : stops <= 14 ? 4 : 5);
export const CLOSENESS = ["Found", "Very close", "Close", "Getting there", "Far", "Very far"];

/** Fewest stops between two stations, and the fewest changes among the ways that achieve it. */
export function hops(n: Network, from: string, to: string, iso: string): { stops: number; changes: number } | null {
  if (from === to) return { stops: 0, changes: 0 };
  // Each ring holds the fewest changes needed to stand at (station, line) after that many stops.
  let ring = new Map<string, { id: string; line: string; changes: number }>();
  const seen = new Set<string>([from]);
  for (const e of n.touching.get(from) ?? []) ring.set(`${from}|${e.line}`, { id: from, line: e.line, changes: 0 });
  for (let stops = 1; ring.size; stops++) {
    const next: typeof ring = new Map();
    for (const at of ring.values()) {
      for (const e of n.touching.get(at.id) ?? []) {
        if (e.future || e.openFrom > iso) continue;
        const id = e.from === at.id ? e.to : e.from;
        if (seen.has(id)) continue;
        const key = `${id}|${e.line}`, changes = at.changes + (e.line === at.line ? 0 : 1), old = next.get(key);
        if (!old || old.changes > changes) next.set(key, { id, line: e.line, changes });
      }
    }
    const done = [...next.values()].filter((x) => x.id === to);
    if (done.length) return { stops, changes: Math.min(...done.map((x) => x.changes)) };
    for (const x of next.values()) seen.add(x.id);
    ring = next;
  }
  return null;
}

export function judge(n: Network, guess: string, answer: string, iso: string): Clue {
  const a = n.station.get(guess)!, b = n.station.get(answer)!, h = hops(n, guess, answer, iso) ?? { stops: 99, changes: 0 };
  const theirs = new Set(openStops(b, iso).map((s) => s.line));
  const shared = [...new Set(openStops(a, iso).map((s) => s.line))].filter((l) => theirs.has(l));
  const bearing = guess === answer ? undefined : bearingTo(a, b);
  return { id: guess, ...h, shared, bearing, compass: bearing === undefined ? undefined : compassOf(bearing), bucket: bucketOf(h.stops) };
}

export const openedYear = (s: Station, iso: string) => openStops(s, iso).map((x) => x.opened!).sort()[0]?.slice(0, 4);

/** Takes the station's own name out of a story, so the clue is a clue. */
export function redact(text: string, s: Station) {
  const words = [s.name, ...Object.values(s.names)].filter(Boolean).flatMap((x) => [x!, ...x!.split(/[\s-]+/)]).filter((w) => w.length > 2 || /[^\x00-\x7f]/.test(w));
  let out = text;
  for (const w of [...new Set(words)].sort((a, b) => b.length - a.length)) out = out.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "____");
  return out.replace(/____(?:[\s-]+____)+/g, "____");
}

// ---- what this device remembers ---------------------------------------------------------------

export type PlayRecord = { v: 1; game?: { date: string; guesses: string[]; clues: number }; /** guesses taken per day; 0 is a miss */ results: Record<string, number> };
export const emptyRecord: PlayRecord = { v: 1, results: {} };
export function readRecord(raw: unknown): PlayRecord {
  const r = raw as Partial<PlayRecord> | null;
  if (!r || r.v !== 1 || typeof r.results !== "object" || !r.results) return emptyRecord;
  const g = r.game;
  return { v: 1, results: r.results, game: g && typeof g.date === "string" && Array.isArray(g.guesses) ? { date: g.date, guesses: g.guesses.slice(0, MAX_GUESSES), clues: g.clues ?? 0 } : undefined };
}
export function tally(results: Record<string, number>, today: string) {
  const spread = Array.from({ length: MAX_GUESSES }, () => 0);
  let played = 0, solved = 0;
  for (const v of Object.values(results)) { played++; if (v > 0) { solved++; spread[v - 1]++; } }
  const run = (day: number) => { let k = 0; while (results[isoOf(day - k)] > 0) k++; return k; };
  const now = dayOf(today);
  // Not having played yet today does not break a streak; missing yesterday does.
  const streak = results[today] === undefined ? run(now - 1) : run(now);
  let best = 0;
  for (const iso of Object.keys(results)) best = Math.max(best, run(dayOf(iso)));
  return { played, solved, missed: played - solved, spread, streak, best };
}

/** One row per guess, five squares, no names. Safe to post anywhere. */
export function shareText(date: string, clues: Clue[], hints: number, url?: string) {
  const won = clues.at(-1)?.bucket === 0;
  const rows = clues.map((c) => {
    const full = 5 - c.bucket;
    return "■".repeat(full) + "□".repeat(5 - full) + (c.bucket === 0 ? " there" : ` ${c.stops} ${c.stops === 1 ? "stop" : "stops"}`);
  });
  return [`Alight ${puzzleNumber(date)}, ${formatDate(date, { day: "numeric", month: "short" })}: ${won ? clues.length : "X"}/${MAX_GUESSES}${hints ? `, ${hints} ${hints === 1 ? "clue" : "clues"}` : ""}`, ...rows, ...(url ? [url] : [])].join("\n");
}
