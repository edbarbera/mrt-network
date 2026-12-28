import "server-only";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Fact, Future, Line, Milestone, Notice, Plan, Station, Story, Way } from "@/lib/types";

/** Words live on the server: pages ship the text they show and nothing more. */
const cache = new Map<string, unknown>();
function read<T>(city: string, file: string): T {
  const p = join(process.cwd(), "src/cities", city, file);
  if (process.env.NODE_ENV !== "production") return JSON.parse(readFileSync(p, "utf8"));
  if (!cache.has(p)) cache.set(p, JSON.parse(readFileSync(p, "utf8")));
  return cache.get(p) as T;
}
export const stations = (c: string) => read<Station[]>(c, "stations.json");
export const lines = (c: string) => read<Line[]>(c, "lines.json");
export const timeline = (c: string) => read<Milestone[]>(c, "timeline.json");
export const future = (c: string) => read<Future[]>(c, "future.json");
export const notices = (c: string) => read<Notice[]>(c, "notices.json");
/** Notices for a station: its own, those for the whole network, and any about the hours of its lines. */
export const noticesAt = (c: string, s: Station) => notices(c).filter((n) => n.stations.includes(s.id) || ((n.hours || !n.stations.length) && n.lines.some((l) => s.stops.some((x) => x.line === l))));
export const ways = (c: string) => read<Record<string, Way[]>>(c, "exits.json");
export const plan = (c: string, id: string) => (existsSync(join(process.cwd(), "src/cities", c, "plans", `${id}.json`)) ? read<Plan>(c, `plans/${id}.json`) : undefined);
export const facts = (c: string) => read<Fact[]>(c, "facts.json");
export function stories(c: string): Story[] {
  return readdirSync(join(process.cwd(), "src/cities", c, "stories")).filter((f) => f.endsWith(".json")).flatMap((f) => { try { return read<Story[]>(c, `stories/${f}`); } catch { return []; } });
}
