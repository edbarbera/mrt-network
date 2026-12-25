"use client";
import { useSearchParams } from "next/navigation";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { plate } from "@/engine/palette";
import { exportAlbum, importAlbum, type Album as Stamps } from "@/lib/album";
import { codesOf, isOpen, type Network } from "@/lib/network";
import type { Line, Station } from "@/lib/types";
import { useAlbum } from "@/lib/useAlbum";
import { Stamp } from "@/stamps/Stamp";
import { useCity } from "@/state/city";
import { set } from "@/state/store";
import { PlacesForNow, type Pick } from "../today";
import { engineRef } from "../MapStage";
import { useDark } from "../play/useDark";
import { OpenStamp } from "./OpenStamp";
import { download } from "./picture";
import css from "./album.module.css";

type Sheet = { line: Line; stations: Station[] };
/** Stations in the order the line runs, branches after the trunk, only what is open. */
function sheetsOf(n: Network, today: string): Sheet[] {
  return n.lines.map((line) => ({
    line, stations: [...new Set(line.branches.flat())].map((id) => n.station.get(id)!).filter((s) => s?.stops.some((x) => x.line === line.id && x.opened && x.opened <= today)),
  })).filter((s) => s.stations.length);
}

export function Album({ picks }: { picks: Pick[] }) {
  const { network, asOf: today, meta } = useCity();
  const asked = useSearchParams().get("stamp") ?? undefined;
  const album = useAlbum(), dark = useDark();
  const pushed = useRef(false), back = useRef<string>(undefined);
  const here = network && asked && network.station.has(asked) && isOpen(network.station.get(asked)!, today) ? asked : undefined;

  const show = useCallback((id: string) => {
    const u = new URL(location.href), was = u.searchParams.has("stamp");
    u.searchParams.set("stamp", id);
    if (was) history.replaceState(null, "", u); else { history.pushState(null, "", u); pushed.current = true; }
  }, []);
  const close = () => {
    if (pushed.current) { pushed.current = false; history.back(); return; }
    const u = new URL(location.href); u.searchParams.delete("stamp"); history.replaceState(null, "", u);
  };

  // The map carries a dot for every stamp collected, and its taps open stamps instead of stations.
  useEffect(() => {
    const color = dark ? "#ff6d94" : "#d3225a";
    set({ marks: new Map([...album.keys()].map((id) => [id, { color }])), selected: here, onPick: (id) => { if (network && isOpen(network.station.get(id)!, today)) show(id); } });
  }, [album, dark, here, network, today, show]);
  useEffect(() => () => set({ marks: undefined, onPick: undefined, selected: undefined }), []);
  useEffect(() => {
    if (here) { back.current = here; engineRef.current?.focus(here); if (innerWidth <= 860) set({ sheet: "full" }); }
    else if (back.current) { engineRef.current?.fit(); if (innerWidth <= 860) set({ sheet: "half" }); }
    document.querySelector("main.scroll")?.scrollTo(0, 0);
  }, [here]);

  if (!network || !today) return <><h1 className="display">Stamp album</h1><p className="small muted" style={{ marginTop: 6 }}>Fetching the sheets.</p></>;
  if (here) return <OpenStamp key={here} station={network.station.get(here)!} network={network} today={today} mark={album.get(here)} close={close} />;
  return <Sheets picks={picks} network={network} today={today} album={album} show={show} from={back.current} city={meta.id} />;
}

function Sheets({ picks, network, today, album, show, from, city }: { picks: Pick[]; network: Network; today: string; album: Stamps; show: (id: string) => void; from?: string; city: string }) {
  const sheets = useMemo(() => sheetsOf(network, today), [network, today]);
  const total = useMemo(() => new Set(sheets.flatMap((s) => s.stations.map((x) => x.id))), [sheets]);
  const have = [...album.keys()].filter((id) => total.has(id)).length;
  const toGet = useMemo(() => picks.filter((p) => total.has(p.id) && !album.has(p.id)), [picks, total, album]);
  const root = useRef<HTMLDivElement>(null);
  // Coming back from a stamp puts you where you left off.
  useEffect(() => {
    if (!from) return;
    const el = root.current?.querySelector<HTMLElement>(`[data-stamp="${from}"]`);
    el?.scrollIntoView({ block: "center" }); el?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={root}>
      <h1 className="display">Stamp album</h1>
      <p className="num" style={{ marginTop: 6 }}>{have ? `${have} of ${total.size} stations postmarked.` : `${total.size} stations, none postmarked yet. Open one to postmark it.`}</p>
      <PlacesForNow picks={toGet} />
      <nav className={css.jump} aria-label="Sheets">
        {sheets.map(({ line, stations }) => (
          <button key={line.id} onClick={() => { const el = document.getElementById(`sheet-${line.id}`); el?.scrollIntoView({ block: "start" }); el?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true }); }}>
            <span className="code" style={plate(line.color)}>{line.short}</span>
            <span className="sr">{line.name}, </span>{stations.filter((s) => album.has(s.id)).length}/{stations.length}
          </button>
        ))}
      </nav>
      {sheets.map(({ line, stations }) => (
        <section key={line.id} id={`sheet-${line.id}`} className={css.sheet} aria-labelledby={`sheet-${line.id}-h`} style={{ "--rows": Math.ceil(stations.length / 3) } as React.CSSProperties}>
          <div className={css.head}>
            <h2 className="h2" id={`sheet-${line.id}-h`} tabIndex={-1}><span className="code" style={plate(line.color)}>{line.short}</span>{line.name}</h2>
            <span className="small muted num">{stations.filter((s) => album.has(s.id)).length} of {stations.length}</span>
          </div>
          <ul className={`${css.grid} ${css.paper}`}>
            {stations.map((s) => { const m = album.get(s.id); return <Tile key={s.id} network={network} today={today} station={s} line={line.id} got={!!m} date={m?.date} show={show} />; })}
          </ul>
        </section>
      ))}
      <Copies city={city} network={network} any={album.size > 0} />
    </div>
  );
}

const Tile = memo(function Tile({ network, today, station, line, got, date, show }: { network: Network; today: string; station: Station; line: string; got: boolean; date?: string; show: (id: string) => void }) {
  const el = useRef<HTMLButtonElement>(null);
  // An interchange sits on several sheets. Its postmark refers to parts by id, so each copy gets its own.
  useLayoutEffect(() => {
    const own = (v: string) => (v.endsWith(`~${line}`) ? v : `${v}~${line}`);
    for (const x of el.current?.querySelectorAll("[id]") ?? []) x.id = own(x.id);
    for (const x of el.current?.querySelectorAll("[href]") ?? []) x.setAttribute("href", own(x.getAttribute("href")!));
    for (const x of el.current?.querySelectorAll("[clip-path]") ?? []) x.setAttribute("clip-path", `url(${own(x.getAttribute("clip-path")!.slice(4, -1))})`);
  }, [got, date, line]);
  // This sheet's own code leads.
  const codes = codesOf(network, station, today).sort((a, b) => Number(b.line === line) - Number(a.line === line));
  return <li><button ref={el} className={css.tile} data-stamp={station.id} onClick={() => show(station.id)}><Stamp station={{ id: station.id, name: station.name, codes }} state={got ? "cancelled" : "mint"} date={date} /></button></li>;
});

function Copies({ city, network, any }: { city: string; network: Network; any: boolean }) {
  const input = useRef<HTMLInputElement>(null), [said, setSaid] = useState("");
  const read = async (f?: File) => {
    if (!f) return;
    try {
      const r = importAlbum(city, await f.text(), (id) => network.station.has(id));
      setSaid(r.added ? `Added ${r.added} ${r.added === 1 ? "stamp" : "stamps"}.` : "Nothing new in that file.");
    } catch (e) { setSaid((e as Error).message); }
    if (input.current) input.current.value = "";
  };
  return (
    <section className="section" style={{ marginTop: 36 }}>
      <h2 className="h2">Keep a copy</h2>
      <p className="small muted">The album lives in this browser and nowhere else. Save a file before you clear it or change phones. Adding a file never removes a stamp.</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <button className="btn" disabled={!any} onClick={() => { download(new Blob([JSON.stringify(exportAlbum(city), null, 1)], { type: "application/json" }), `alight-album-${city}.json`); setSaid("Saved."); }}>Save album file</button>
        <button className="btn" onClick={() => input.current?.click()}>Add from a file</button>
        <input ref={input} type="file" accept="application/json,.json" hidden onChange={(e) => read(e.target.files?.[0])} />
      </div>
      <p className="small" role="status">{said}</p>
    </section>
  );
}
