"use client";
import { useEffect, useState } from "react";
import { exitsFor, isShut } from "@/lib/ways";
import type { Exit, Way } from "@/lib/types";
import { useCity } from "@/state/city";

export type Ways = Record<string, Way[]>;
const none: Ways = {}, once = new Map<string, Promise<Ways>>();
/** What every exit in the city leads to, fetched the first time it is wanted. A failed try is not remembered. */
export function loadWays(city: string): Promise<Ways> {
  if (!once.has(city)) once.set(city, fetch(`/${city}/exits`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).catch(() => { once.delete(city); return none; }));
  return once.get(city)!;
}
export function useWays(city: string, wanted: boolean): Ways {
  const [ways, setWays] = useState(none);
  useEffect(() => { let on = true; if (wanted) loadWays(city).then((w) => { if (on) setWays(w); }); return () => { on = false; }; }, [city, wanted]);
  return ways;
}

const FEW = 4;
/** Every exit of a station with what it leads to. The letter opens the exit in Google Maps. */
export function ExitList({ exits, ways }: { exits: Exit[]; ways: Way[] }) {
  const { today } = useCity(), [all, setAll] = useState(false);
  const rows = exits.filter((e, i) => exits.findIndex((x) => x.code === e.code) === i).map((e) => ({ e, way: ways.find((w) => w.code === e.code) }));
  return (
    <>
      <ul className="rows">
        {rows.map(({ e, way }) => {
          const shut = way && today && isShut(way, today), to = all ? way?.to : way?.to.slice(0, FEW);
          return (
            <li key={e.code} className="exit-row">
              <a className="exit-code" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${e.lat},${e.lng}`}><span className="sr">Exit </span>{e.code}<span className="sr"> on Google Maps</span></a>
              <div>
                {shut && <p className="small" style={{ color: "var(--bad)" }}><b>{way.closed}.</b></p>}
                {to?.length ? <p className="small"><b>{to[0]}</b>{to.length > 1 && `, ${to.slice(1).join(", ")}`}</p> : <p className="small muted">No list of places for this exit.</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {ways.some((w) => w.to.length > FEW) && <button className="linkish small" style={{ justifySelf: "start", minHeight: 32 }} aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer places" : "Show every place"}</button>}
    </>
  );
}

const either = (codes: string[]) => new Intl.ListFormat("en-GB", { type: "disjunction" }).format(codes);
/** The two best exits for a place, in words, or nothing when no list names it. */
export function wayOut(ways: Way[] | undefined, place: string, iso: string) {
  const best = exitsFor(ways ?? [], place, iso).slice(0, 2).map((w) => w.code);
  return best.length ? `Leave by Exit ${either(best)} for ${place}` : "";
}

/** The end of a trip: which exit to take, by name when the place is known. */
export function Leave({ station, place }: { station: string; place: string }) {
  const { meta, network, today } = useCity(), ways = useWays(meta.id, true)[station], s = network?.station.get(station);
  if (!s || !ways || !today) return null;
  const out = place && wayOut(ways, place, today);
  return (
    <section className="section" style={{ marginTop: 12 }}>
      {out && <p className="note"><b>{out}.</b></p>}
      <details><summary style={{ cursor: "pointer", minHeight: 32 }}>{out ? "Every exit at" : "Which exit to take at"} {s.name}</summary><div className="stack" style={{ marginTop: 8 }}><ExitList exits={s.exits} ways={ways} /></div></details>
    </section>
  );
}
