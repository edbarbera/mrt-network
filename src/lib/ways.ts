import type { Way } from "./types";

export const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f'’.]/g, "").replace(/-/g, " ").trim();
/** A place without the floor or direction in brackets: "Hillion Mall (B3)" and "Hillion Mall" are one place to someone looking for it. */
export const bare = (s: string) => s.replace(/\s*\([^()]*\)/g, "").trim();
export const isShut = (w: Way, iso: string) => !!w.closed && (!w.until || iso <= w.until);

/** The exits that lead to a place, best first: the nearer the front of its list, the closer the exit. Shut exits are left out. */
export function exitsFor(ways: Way[], place: string, iso: string): Way[] {
  const p = plain(bare(place));
  if (!p) return [];
  const at = ways.map((w) => ({ w, i: w.to.findIndex((t) => plain(bare(t)) === p) })).filter((x) => x.i >= 0 && !isShut(x.w, iso));
  return at.sort((a, b) => a.i - b.i).map((x) => x.w);
}

/** The first place in the lists that matches what was typed, by its start before its middle. */
export function findPlace(ways: Way[], q: string, iso: string): string | undefined {
  const p = plain(q), all = ways.filter((w) => !isShut(w, iso)).flatMap((w) => w.to).map(bare);
  return all.find((t) => plain(t).startsWith(p)) ?? all.find((t) => plain(t).includes(p));
}
