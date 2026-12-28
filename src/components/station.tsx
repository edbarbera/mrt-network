"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Stamp } from "@/stamps/Stamp";
import { formatDate, opening, serviceNow } from "@/lib/clock";
import { clockOf, duration, serviceDay } from "@/lib/lastTrain";
import { codesOf } from "@/lib/network";
import { heading, waysFrom } from "@/lib/services";
import { departures, minute } from "@/lib/timetable";
import type { Notice, Place } from "@/lib/types";
import { useAlbum } from "@/lib/useAlbum";
import { useCity, useNow } from "@/state/city";
import { set, useApp } from "@/state/store";
import { Codes } from "./Codes";
import { ModelButton } from "./Model";
import { MapButton } from "./StationMap";
import { clockAt, lateNotice, NoticeList } from "./today";

export function StationStamp({ id }: { id: string }) {
  const { network, meta, asOf } = useCity(), album = useAlbum();
  const s = network?.station.get(id);
  if (!s) return <div style={{ width: 128, height: 154, flex: "none" }} />;
  const got = album.get(id);
  const codes = codesOf(network!, s, asOf).map((c) => ({ code: c.code, color: c.color }));
  return <Link href={`/${meta.id}/album?stamp=${id}`} scroll={false} aria-label={`${s.name} stamp, ${got ? "postmarked" : "not collected"}. Open in album`} style={{ flex: "none", rotate: "2deg", filter: "drop-shadow(0 3px 6px rgb(8 30 50 / .22))" }}>
    <Stamp station={{ id, name: s.name, codes: codes.length ? codes : [{ code: s.stops[0].code, color: network!.line.get(s.stops[0].line)!.color }] }} state={got ? "cancelled" : "mint"} date={got?.date} size={128} />
  </Link>;
}

/** Nothing runs to a station before it opens, so there is nothing to plan yet. */
export function StationActions({ id, opens, map }: { id: string; opens?: string; map?: boolean }) {
  const { meta, asOf } = useCity(), { push } = useRouter();
  if (!opens || (asOf && opens > asOf)) return null;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 16 }}>
      <button className="btn primary" onClick={() => push(`/${meta.id}/plan?to=${id}`, { scroll: false })}>Go here</button>
      <button className="btn" onClick={() => push(`/${meta.id}/plan?from=${id}`, { scroll: false })}>Leave from here</button>
      <button className="btn" style={{ gridColumn: "1 / -1" }} onClick={() => set({ view: "minutes", origin: id, sheet: "peek" })}>Redraw the map in minutes from here</button>
      {map && <MapButton station={id} />}
      {meta.model && <ModelButton station={id}>Step inside in 3D</ModelButton>}
      {meta.model && <p className="source" style={{ gridColumn: "1 / -1" }}>3D model by <a href={meta.model.repo} target="_blank" rel="noreferrer">{meta.model.author}</a>. Parts of many stations are estimates.</p>}
    </div>
  );
}

/** What could spoil a trip here, said before anything else: not open yet, or a lift out. */
export function StationAlerts({ id, opens }: { id: string; opens?: string }) {
  const { meta, asOf } = useCity(), lifts = useApp((s) => s.live?.lifts.data)?.filter((l) => l.station === id) ?? [];
  if (opens && asOf && opens > asOf) return <p className="note" style={{ marginTop: 16 }}>Not open yet. The first passengers board on {opening(opens, meta.opensAt)}, and trips to here can be planned from then.</p>;
  if (!opens) return <p className="note" style={{ marginTop: 16 }}>Not open yet.</p>;
  return lifts.map((l, i) => <p key={i} className="note" style={{ marginTop: 16 }}><b>Lift out of service.</b> {l.text}</p>);
}

export function StationNow({ id, opens }: { id: string; opens?: string }) {
  const { meta, asOf } = useCity(), live = useApp((s) => s.live);
  const w = live?.weather.data?.stations[id], crowd = live?.crowd.data?.[id];
  if (!opens || (asOf && opens > asOf)) return null;
  return (
    <section className="section">
      <h2 className="h2">Up at street level</h2>
      {w ? (
        <p className="num">
          {w.tempC !== undefined && <b>{w.tempC.toFixed(1)}°C</b>}{w.humidity !== undefined && `, ${Math.round(w.humidity)}% humidity`}{w.rainMm !== undefined && (w.rainMm > 0 ? `, raining (${w.rainMm} mm in 5 minutes)` : ", dry")}.
          {w.forecast && ` Next two hours: ${w.forecast.toLowerCase()}.`}{w.heat && ` Heat stress ${w.heat.toLowerCase()}${w.heat === "High" ? ": keep the walk short and shaded" : ""}.`}
        </p>
      ) : <p className="muted">{live ? "No reading nearby right now." : "Reading the nearest weather station."}</p>}
      {crowd && <p>Platform crowding: <b>{crowd}</b>. <span className="source">LTA, {clockAt(live?.crowd.at, meta.timezone)}</span></p>}
      {w && <p className="source num">Nearest NEA sensors{live?.weather.at && `, ${clockAt(live.weather.at, meta.timezone)}`}{live?.weather.state === "stale" && " (old reading)"}</p>}
    </section>
  );
}

export function StationTrains({ id, notices, opens }: { id: string; notices: Notice[]; opens?: string }) {
  const { network, meta, asOf } = useCity(), now = useNow(meta.timezone, 15_000), alerts = useApp((s) => s.live?.alerts.data?.alerts);
  const [all, setAll] = useState(false);
  const day = now && serviceDay(now, meta), iso = day?.iso, kind = day?.kind;
  const ways = useMemo(() => (network && iso && kind && asOf ? waysFrom(network, id, kind, iso, asOf) : []), [network, id, iso, kind, asOf]);
  if (opens && asOf && opens > asOf) return null;
  if (!network || !now || !iso || !kind) return <section className="section" style={{ minHeight: 300 }}><h2 className="h2">Next trains</h2></section>;
  const t = serviceNow(now), lines = [...new Set(ways.map((w) => w.line))], short = ways.reduce((n, w) => n + w.rest.length, 0);
  const extended = lateNotice(notices, iso, lines), later = new Set(extended ? notices.filter((n) => n.hours === "later" && n.from <= iso && n.to >= iso).flatMap((n) => n.lines) : []);
  const leaving = departures(network, id, kind, iso).filter((d) => d.at >= t - 0.5), hit = alerts?.find((a) => lines.includes(a.line));
  const chip = (id: string) => { const l = network.line.get(id)!; return <Codes codes={[{ code: l.short, color: l.color }]} />; };
  const lastRow = (key: string, line: string, label: string, at: number, first?: number) => {
    const left = at - t, runsOn = later.has(line);
    return (
      <li key={key} className="row">
        <span>{chip(line)} {label}</span>
        <span className="num" style={{ textAlign: "right" }}><b>{clockOf(at)}</b>{left > 0 && left < 180 && <span className="small" style={{ color: left < 30 && !runsOn ? "var(--bad)" : "var(--ink-2)" }}> in {duration(left)}</span>}{left <= 0 && <span className="small muted">{runsOn ? " usually" : " gone"}</span>}{first !== undefined && <span className="small muted" style={{ display: "block" }}>first {clockOf(first)}</span>}</span>
      </li>
    );
  };
  return (
    <>
      <section className="section">
        <h2 className="h2">Next trains</h2>
        {hit && <p className="note"><b>{network.line.get(hit.line)!.name} has a disruption.</b> Do not count on these times.</p>}
        <ul className="rows">
          {ways.map((w) => {
            const coming = leaving.filter((d) => d.line === w.line && d.path[0] === w.next).slice(0, 3), lap = w.board !== w.label;
            // The row is named after the next train, and a later one says so if it goes somewhere else.
            const far = lap || !coming.length ? w.full : coming[0].path.length, label = far === w.full ? w.board : heading(network, id, coming[0], asOf);
            const next = coming.map((d) => {
              const to = d.path.length === w.full ? w.label : heading(network, id, d, asOf);
              return { at: d.at, in: Math.max(0, Math.floor(d.at - t)), odd: d.path.length < far ? `ends ${to}` : !lap && d.path.length > far ? `on to ${to}` : "" };
            });
            const soon = next.length > 0 && next[0].in < 60;
            return (
              <li key={`${w.line}:${w.next}`} className="row">
                <span style={{ flex: "none", maxWidth: "60%" }}>{chip(w.line)} {label}</span>
                <span className="num" style={{ textAlign: "right" }}>
                  {!next.length ? <span className="small muted">{later.has(w.line) ? "running late tonight" : "finished"}</span>
                    : !soon ? <span className="small muted">first {clockOf(minute(next[0].at))}</span>
                    : <><b>{next[0].in ? `${next[0].in} min` : "now"}</b>{next[0].odd && <span className="small muted"> ({next[0].odd})</span>}{next.length > 1 && <span className="small muted" style={{ display: "block" }}>then {next.slice(1).map((x) => `${x.in}${x.odd && ` (${x.odd})`}`).join(", ")}</span>}</>}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="source">Scheduled by LTA, not live positions. Trains can run early or late.</p>
      </section>
      <section className="section">
        <h2 className="h2">Last trains tonight</h2>
        {extended && <p className="note"><b>Trains run later than this tonight.</b> The times below are the usual ones. {extended.body}</p>}
        <ul className="rows">
          {ways.flatMap((w) => [lastRow(`${w.line}:${w.next}`, w.line, w.label, w.main.last, w.first), ...(all ? w.rest.map((r) => lastRow(`${w.line}:${w.next}:${r.label}`, w.line, r.label, r.service.last)) : [])])}
        </ul>
        {short > 0 && <button className="linkish small" style={{ justifySelf: "start" }} onClick={() => setAll(!all)}>{all ? "Show the usual last trains only" : `Show ${short} more for other destinations`}</button>}
        {ways.length > 0 && <Link className="small" style={{ justifySelf: "start", padding: "4px 0" }} href={`/${meta.id}/${id}/timetable`} scroll={false}>Full timetable</Link>}
        <p className="source">From LTA&rsquo;s timetable of {formatDate(network.timetable.accessed)}. Leave a margin.</p>
      </section>
      <NoticeList items={notices} />
    </>
  );
}

export function Places({ title, items, filter }: { title: string; items: Place[]; filter?: boolean }) {
  const [dry, setDry] = useState(false), roof = items.some((x) => x.indoor) && items.some((x) => !x.indoor);
  return (
    <section className="section">
      <div className="row"><h2 className="h2">{title}</h2>{filter && roof && <label className="small" style={{ display: "flex", gap: 6, alignItems: "center", cursor: "pointer", minHeight: 32 }}><input type="checkbox" checked={dry} onChange={(e) => setDry(e.target.checked)} style={{ accentColor: "var(--mark)", width: 16, height: 16 }} />Under a roof</label>}</div>
      <ul className="rows">
        {items.filter((x) => !dry || x.indoor).map((x) => <li key={x.name}><div className="row"><b>{x.name}</b>{(x.free || x.indoor) && <span className="small muted">{[x.free && "free", x.indoor && "indoors"].filter(Boolean).join(", ")}</span>}</div><p className="small">{x.note}</p></li>)}
      </ul>
    </section>
  );
}
