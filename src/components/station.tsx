"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Stamp } from "@/stamps/Stamp";
import { opening, serviceMinutes, serviceNow } from "@/lib/clock";
import { duration, serviceDay } from "@/lib/lastTrain";
import { codesOf } from "@/lib/network";
import type { Notice, Place } from "@/lib/types";
import { useAlbum } from "@/lib/useAlbum";
import { useCity, useNow } from "@/state/city";
import { set, useApp } from "@/state/store";
import { Codes } from "./Codes";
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
export function StationActions({ id, opens }: { id: string; opens?: string }) {
  const { meta, asOf } = useCity(), { push } = useRouter();
  if (!opens || (asOf && opens > asOf)) return null;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 16 }}>
      <button className="btn primary" onClick={() => push(`/${meta.id}/plan?to=${id}`, { scroll: false })}>Go here</button>
      <button className="btn" onClick={() => push(`/${meta.id}/plan?from=${id}`, { scroll: false })}>Leave from here</button>
      <button className="btn" style={{ gridColumn: "1 / -1" }} onClick={() => set({ view: "minutes", origin: id, sheet: "peek" })}>Redraw the map in minutes from here</button>
    </div>
  );
}

export function StationNow({ id, opens }: { id: string; opens?: string }) {
  const { meta, asOf } = useCity(), live = useApp((s) => s.live);
  const w = live?.weather.data?.stations[id], crowd = live?.crowd.data?.[id], lifts = live?.lifts.data?.filter((l) => l.station === id) ?? [];
  if (opens && asOf && opens > asOf) return <p className="note" style={{ marginTop: 16 }}>Not open yet. The first passengers board on {opening(opens, meta.opensAt)}, and trips to here can be planned from then.</p>;
  if (!opens) return <p className="note" style={{ marginTop: 16 }}>Not open yet.</p>;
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
      {lifts.map((l, i) => <p key={i} className="note"><b>Lift out of service.</b> {l.text}</p>)}
      {w && <p className="source num">Nearest NEA sensors{live?.weather.at && `, ${clockAt(live.weather.at, meta.timezone)}`}{live?.weather.state === "stale" && " (old reading)"}</p>}
    </section>
  );
}

export function StationTrains({ id, notices, opens }: { id: string; notices: Notice[]; opens?: string }) {
  const { network, meta, asOf } = useCity(), now = useNow(meta.timezone, 15_000);
  const [all, setAll] = useState(false);
  const day = now && serviceDay(now, meta), iso = day?.iso, kind = day?.kind;
  const rows = useMemo(() => {
    if (!network || !iso || !kind) return [];
    return (network.ops.firstLast[id] ?? []).map((r) => {
      const to = network.station.get(r.towards)?.name ?? r.towards, connects = /last connection/i.test(r.towards);
      return { ...r, l: r.last[kind], f: r.first[kind], to, old: !!r.validTo && r.validTo < iso, connects, main: connects || Object.values(r.first).some(Boolean) };
    }).filter((r) => r.l || r.f)
      // Rows that only say when the first train leaves go last: this list is read at night.
      .sort((a, b) => Number(!a.l) - Number(!b.l));
  }, [network, id, iso, kind]);
  if (opens && asOf && opens > asOf) return null;
  if (!network || !now || !iso) return <section className="section" style={{ minHeight: 160 }}><h2 className="h2">Last trains tonight</h2></section>;
  const main = rows.filter((r) => r.main), shown = all || !main.length ? rows : main, t = serviceNow(now), short = rows.length - main.length;
  const extended = lateNotice(notices, iso, [...new Set(rows.map((r) => r.line))]), later = new Set(extended ? notices.filter((n) => n.hours === "later" && n.from <= iso && n.to >= iso).flatMap((n) => n.lines) : []);
  return (
    <section className="section">
      <h2 className="h2">Last trains tonight</h2>
      {extended && <p className="note"><b>Trains run later than this tonight.</b> The times below are the usual ones. {extended.body}</p>}
      {rows.length ? (
        <ul className="rows">
          {shown.map((r, i) => {
            const line = network.line.get(r.line)!, left = r.l ? serviceMinutes(r.l) - t : null, runsOn = later.has(r.line);
            return (
              <li key={i} className="row">
                <span><Codes codes={[{ code: line.short, color: line.color }]} /> {r.to}</span>
                <span className="num" style={{ textAlign: "right" }}>{r.l && <b>{r.l}</b>}{left !== null && left > 0 && left < 180 && <span className="small" style={{ color: left < 30 && !runsOn ? "var(--bad)" : "var(--ink-2)" }}> in {duration(left)}</span>}{left !== null && left <= 0 && <span className="small muted">{runsOn ? " usually" : " gone"}</span>}{r.f && <span className="small muted" style={{ display: "block" }}>{r.l ? "first" : "first train only,"} {r.f}</span>}</span>
              </li>
            );
          })}
        </ul>
      ) : <p className="muted">No published times for this station yet.</p>}
      {short > 0 && main.length > 0 && <button className="linkish small" style={{ justifySelf: "start" }} onClick={() => setAll(!all)}>{all ? "Hide trains that stop short" : `Show ${short} more that stop short of the end of the line`}</button>}
      {rows.some((r) => r.old) && <p className="small"><b>{[...new Set(rows.filter((r) => r.old).map((r) => network.line.get(r.line)!.name))].join(" and ")}:</b> these times are from before the line was extended. New ones are not published here yet, so check at the station.</p>}
      <p className="source">Published times from LTA and SBS Transit, as of {network.ops.asOf}. Leave a margin.</p>
      <NoticeList items={notices} />
    </section>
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
