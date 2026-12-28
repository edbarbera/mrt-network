"use client";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";
import { opening } from "@/lib/clock";
import { codesOf, isOpen } from "@/lib/network";
import { bare, exitsFor, findPlace, plain } from "@/lib/ways";
import { useCity } from "@/state/city";
import { set } from "@/state/store";
import { Codes } from "./Codes";
import { loadWays, type Ways } from "./Exits";
import { Icon } from "./icons";

type Hit = { id: string; name: string; /** the place asked for, and the exit for it */ why?: string; exit?: string; soon?: string; score: number };
let placesOnce: Promise<Record<string, string[]>> | null = null;

/** Finds a station by name, code, Chinese, Malay or Tamil name, or by something near it. */
export function StationSearch({ onPick, placeholder = "Station, code or place", label = "Find a station", value = "", autoFocus }: { onPick: (id: string, place?: string) => void; placeholder?: string; label?: string; value?: string; autoFocus?: boolean }) {
  const { network, meta, asOf, today } = useCity();
  const [q, setQ] = useState(value), [open, setOpen] = useState(false), [at, setAt] = useState(0);
  const [places, setPlaces] = useState<Record<string, string[]>>({}), [ways, setWays] = useState<Ways>({});
  const id = useId(), input = useRef<HTMLInputElement>(null);
  const [was, setWas] = useState(value);
  if (was !== value) { setWas(value); setQ(value); }

  const hits = useMemo<Hit[]>(() => {
    if (!network || !q.trim()) return [];
    const p = plain(q), out: Hit[] = [];
    for (const s of network.stations) {
      const soon = isOpen(s, asOf) ? undefined : s.stops.map((x) => x.opened).filter(Boolean).sort()[0];
      if (!soon && !isOpen(s, asOf)) continue;
      const name = plain(s.name);
      let score = name === p ? 100 : name.startsWith(p) ? 80 : name.split(" ").some((w) => w.startsWith(p)) ? 60 : name.includes(p) && p.length > 2 ? 40 : 0;
      if (s.stops.some((x) => x.code.toLowerCase() === p.replace(/\s/g, ""))) score = 110;
      const other = Object.values(s.names).find((x) => x && plain(x).includes(p));
      if (!score && other) score = 50;
      let why: string | undefined;
      if (!score && p.length > 2) { why = places[s.id]?.find((x) => plain(x).includes(p)); if (why) score = plain(why).startsWith(p) ? 45 : 30; }
      if (!score && p.length > 2 && ways[s.id]) { why = findPlace(ways[s.id], q, today); if (why) score = plain(why).startsWith(p) ? 44 : 29; }
      const exit = why && ways[s.id] ? exitsFor(ways[s.id], why, today)[0]?.code : undefined;
      if (score) out.push({ id: s.id, name: s.name, why, exit, soon, score: soon ? score - 5 : score });
    }
    return out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, 8);
  }, [q, network, places, ways, asOf, today]);

  const show = (i: number) => { setAt(i); document.getElementById(`${id}-${i}`)?.scrollIntoView({ block: "nearest" }); };
  const choose = (h?: Hit) => { if (!h) return; setQ(h.name); setOpen(false); if (innerWidth <= 860) set({ sheet: "half" }); onPick(h.id, h.why && bare(h.why)); input.current?.blur(); };
  return (
    <div className="search">
      <label className="sr" htmlFor={id}>{label}</label>
      <Icon.search />
      <input ref={input} id={id} type="text" role="combobox" autoComplete="off" autoFocus={autoFocus} enterKeyHint="go" aria-expanded={open && hits.length > 0} aria-controls={`${id}-list`} aria-activedescendant={open && hits[at] ? `${id}-${at}` : undefined} placeholder={placeholder} value={q}
        onFocus={(e) => { e.target.select(); if (innerWidth <= 860) set({ sheet: "full" }); placesOnce ??= fetch(`/${meta.id}/places`).then((r) => r.json()).catch(() => ({})); placesOnce.then(setPlaces); loadWays(meta.id).then(setWays); if (q) setOpen(true); }}
        onBlur={() => { setOpen(false); if (value && q !== value) { if (q.trim()) setQ(value); else onPick(""); } }}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setAt(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); show(Math.max(0, Math.min(hits.length - 1, at + 1))); }
          else if (e.key === "ArrowUp") { e.preventDefault(); show(Math.max(0, at - 1)); }
          else if (e.key === "Enter") { e.preventDefault(); choose(hits[at]); }
          else if (e.key === "Escape") setOpen(false);
        }} />
      {open && q.trim() && network && (
        <ul className="results" role="listbox" id={`${id}-list`} aria-label="Stations">
          {hits.map((h, i) => (
            <li key={h.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(h)} onPointerEnter={() => setAt(i)}>
              <span><b>{h.name}</b>{h.why && <span className="small muted" style={{ display: "block" }}>for {h.why}{h.exit && `, Exit ${h.exit}`}</span>}{h.soon && <span className="small muted" style={{ display: "block" }}>opens {opening(h.soon, meta.opensAt)}</span>}</span>
              <Codes codes={codesOf(network, network.station.get(h.id)!, h.soon ?? asOf)} />
            </li>
          ))}
          {!hits.length && <li className="muted" role="option" aria-selected="false">No station matches that. Try a code such as NS16.</li>}
        </ul>
      )}
    </div>
  );
}
export function GoSearch() {
  const { meta } = useCity();
  const { push } = useRouter();
  return <StationSearch onPick={(id) => push(`/${meta.id}/${id}`, { scroll: false })} placeholder="Station, code or place" />;
}
