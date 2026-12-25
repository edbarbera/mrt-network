import { memory } from "@/state/store";
import { km } from "./network";
import type { Station } from "./types";

export { useAlbum } from "./useAlbum";

/** A dated postmark was earned near the station. An undated one is the visitor's word for it. */
export type Postmark = { how: "near"; date: string } | { how: "before"; date?: undefined };
export type Album = ReadonlyMap<string, Postmark>;
type Stored = { v: 1; stations: Record<string, Postmark> };
export type AlbumFile = Stored & { app: "alight"; kind: "album"; city: string };

export const NEAR_KM = 0.5;
export const emptyAlbum: Album = new Map();
const cache = new Map<string, Album>(), subs = new Set<() => void>();
const keyOf = (city: string) => `album:${city}`;

const isMark = (x: unknown): x is Postmark => {
  const p = x as Postmark | null;
  return !!p && typeof p === "object" && (p.how === "before" || (p.how === "near" && typeof p.date === "string" && /^\d{4}-\d\d-\d\d$/.test(p.date)));
};
/** Keeps what it understands and drops the rest. */
export function parseStored(raw: unknown): Album {
  const r = raw as Partial<Stored> | null;
  if (!r || typeof r !== "object" || r.v !== 1 || !r.stations || typeof r.stations !== "object") return emptyAlbum;
  return new Map(Object.entries(r.stations).filter(([, p]) => isMark(p)).map(([id, p]) => [id, p.how === "near" ? { how: "near", date: p.date } : { how: "before" }]));
}
const pack = (a: Album): Stored => ({ v: 1, stations: Object.fromEntries(a) });

export function readAlbum(city: string): Album {
  let a = cache.get(city);
  if (!a) cache.set(city, (a = parseStored(memory.read<unknown>(keyOf(city), null))));
  return a;
}
function save(city: string, a: Album) {
  cache.set(city, a); memory.write(keyOf(city), pack(a));
  subs.forEach((f) => f());
}
export function subscribeAlbum(f: () => void) {
  // Another tab may be collecting too.
  const other = (e: StorageEvent) => { if (!e.key || e.key.startsWith("alight:album:")) { cache.clear(); f(); } };
  subs.add(f); addEventListener("storage", other);
  return () => { subs.delete(f); removeEventListener("storage", other); };
}

export const isCollected = (city: string, id: string) => readAlbum(city).has(id);
/** A dated postmark is never replaced by an undated one, nor by a later date. */
const better = (a: Postmark | undefined, b: Postmark): Postmark => (!a ? b : a.how === "before" ? b : b.how === "near" && b.date < a.date ? b : a);
export function collect(city: string, id: string, mark: Postmark) {
  const a = new Map(readAlbum(city));
  a.set(id, better(a.get(id), mark)); save(city, a);
}
export function uncollect(city: string, id: string) {
  const a = new Map(readAlbum(city));
  if (a.delete(id)) save(city, a);
}

export const exportAlbum = (city: string): AlbumFile => ({ app: "alight", kind: "album", city, ...pack(readAlbum(city)) });
/** Adds a file to what is already here. Nothing collected is lost. Returns how many stamps were new. */
export function importAlbum(city: string, text: string, known: (id: string) => boolean): { added: number; total: number } {
  let f: Partial<AlbumFile>;
  try { f = JSON.parse(text); } catch { throw new Error("That file is not an album."); }
  if (f?.app !== "alight" || f.kind !== "album") throw new Error("That file is not an album.");
  if (f.v !== 1) throw new Error("That album was saved by a newer version of Alight.");
  if (f.city !== city) throw new Error("That album is for another city.");
  const a = new Map(readAlbum(city)), before = a.size, theirs = [...parseStored(f)].filter(([id]) => known(id));
  for (const [id, p] of theirs) a.set(id, better(a.get(id), p));
  save(city, a);
  return { added: a.size - before, total: theirs.length };
}

/** Distance to the station or its nearest exit, whichever is closer. */
export const kmToStation = (s: Station, at: { lat: number; lng: number }) => Math.min(km(s, at), ...s.exits.map((e) => km(e, at)));
