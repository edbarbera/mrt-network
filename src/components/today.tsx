"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { daysUntil, formatDate } from "@/lib/clock";
import { serviceDay } from "@/lib/lastTrain";
import type { Fact, Future, Notice } from "@/lib/types";
import { useCity, useNow } from "@/state/city";
import { set, useApp } from "@/state/store";

type Names = Record<string, string>;
export const clockAt = (iso: string | undefined, tz: string) => (iso ? new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso)) : "");
const list = (xs: string[]) => new Intl.ListFormat("en-GB").format(xs);

/** The next thing to open, counted down in days. Vanishes a fortnight after it happens. */
export function Opening({ items, names }: { items: Future[]; names: Names }) {
  const { meta } = useCity(), now = useNow(meta.timezone, 60_000);
  const next = now && items.map((f) => ({ f, d: daysUntil(f.date!, now.iso) })).filter((x) => x.d >= -14 && x.d <= 120).sort((a, b) => Math.abs(a.d) - Math.abs(b.d))[0];
  if (!next) return null;
  const { f, d } = next, time = f.dateLabel?.split(",")[1]?.trim();
  return (
    <section className="note" style={{ marginTop: 20 }}>
      <h2 className="h2">{d > 1 ? `Opening in ${d} days` : d === 1 ? `Opening tomorrow${time ? ` at ${time}` : ""}` : d === 0 ? `Opening today${time ? ` at ${time}` : ""}` : `Open ${-d === 1 ? "since yesterday" : `for ${-d} days`}`}</h2>
      <p style={{ marginTop: 4 }}>{f.body}</p>
      <p className="codes" style={{ gap: 12, marginTop: 8 }}>{f.stations?.map((s) => names[s] && <Link key={s} className="linkish" href={`/${meta.id}/${s}`} scroll={false}>{names[s]}</Link>)}</p>
    </section>
  );
}

/** Notices in force on a service day that change when trains run. */
export const lateNotice = (items: Notice[], iso: string, lines: string[]) => items.find((n) => n.hours === "later" && n.from <= iso && n.to >= iso && n.lines.some((l) => lines.includes(l)));

export function NoticeList({ items }: { items: Notice[] }) {
  const [all, setAll] = useState(false);
  const { meta } = useCity(), now = useNow(meta.timezone, 60_000);
  const { iso } = now ? serviceDay(now, meta) : { iso: "" };
  const rows = items.filter((n) => iso && n.to >= iso && daysUntil(n.from, iso) <= 7).sort((a, b) => daysUntil(a.to, a.from) - daysUntil(b.to, b.from) || a.from.localeCompare(b.from));
  if (!rows.length) return null;
  return (<>
    <ul className="rows">
      {rows.slice(0, all ? undefined : 2).map((n) => (
        <li key={n.id}>
          <details>
            <summary style={{ cursor: "pointer", fontWeight: 600 }}>{n.title}<span className="small muted" style={{ fontWeight: 450 }}>{n.from <= iso ? (n.to === n.from ? ", tonight" : ", now") : `, from ${formatDate(n.from, { day: "numeric", month: "short" })}`}</span></summary>
            <p className="small" style={{ marginTop: 6 }}>{n.body} <a href={n.source} rel="noreferrer" target="_blank">Official notice</a></p>
          </details>
        </li>
      ))}
    </ul>
    {rows.length > 2 && !all && <button className="linkish small" style={{ justifySelf: "start" }} onClick={() => setAll(true)}>{rows.length - 2} more {rows.length === 3 ? "notice" : "notices"}</button>}
  </>);
}

export function Service({ notices, names }: { notices: Notice[]; names: Names }) {
  const { meta, network } = useCity();
  const a = useApp((s) => s.live?.alerts);
  const at = clockAt(a?.at, meta.timezone);
  return (
    <section className="section">
      <h2 className="h2">Train service</h2>
      {(a?.state === "live" || a?.state === "stale") && a.data ? (
        <>
          <p>{a.data.normal ? <><b style={{ color: "var(--good)" }}>Running normally</b> on every line.</> : <b style={{ color: "var(--bad)" }}>Disruption reported.</b>} <span className="small muted">{a.source}{at && `, ${at}`}</span></p>
          {a.data.alerts.map((x, i) => (
            <div key={i} className="note"><b>{network?.line.get(x.line)?.name ?? x.line}</b>{x.stations.length > 0 && <>: {list(x.stations.map((s) => names[s] ?? s))}</>}<p className="small">{x.message}</p>
              {x.freeBus && <p className="small"><b>Free buses:</b> {x.freeBus}</p>}
              {x.shuttle && <p className="small"><b>Shuttle:</b> {x.shuttle}</p>}
            </div>
          ))}
          {a.data.messages.filter((m) => !a.data!.alerts.some((x) => x.message === m.text)).slice(0, 3).map((m) => (
            <p key={m.at + m.text} className="note small">{m.text} <span className="source">LTA, {clockAt(m.at, meta.timezone)}</span></p>
          ))}
        </>
      ) : <p className="muted">Live status is not connected here yet. Check <a href="https://www.lta.gov.sg/content/ltagov/en/map/train.html" target="_blank" rel="noreferrer">LTA&rsquo;s train service page</a> before you rely on a line.</p>}
      <NoticeList items={notices} />
    </section>
  );
}

export function WeatherNow({ names }: { names: Names }) {
  const { meta } = useCity(), w = useApp((s) => s.live?.weather);
  const view = useMemo(() => {
    const e = Object.entries(w?.data?.stations ?? {}).filter(([id]) => names[id]);
    const t = e.filter(([, x]) => x.tempC !== undefined).sort((a, b) => a[1].tempC! - b[1].tempC!);
    const wet = e.filter(([, x]) => (x.rainMm ?? 0) > 0).sort((a, b) => b[1].rainMm! - a[1].rainMm!);
    const heat = e.some(([, x]) => x.heat === "High") ? "High" : e.some(([, x]) => x.heat === "Moderate") ? "Moderate" : e.some(([, x]) => x.heat) ? "Low" : undefined;
    const gauged = e.filter(([, x]) => x.rainMm !== undefined).length;
    return { cool: t[0], hot: t[t.length - 1], wet, heat, gauged };
  }, [w, names]);
  const c = w?.data?.city;
  const S = ({ id }: { id: string }) => <Link href={`/${meta.id}/${id}`} scroll={false}>{names[id]}</Link>;
  return (
    <section className="section">
      <h2 className="h2">Out on the street</h2>
      {!w ? <p className="muted">Reading the weather stations.</p> : !view.hot ? <p className="muted">The weather sensors are not answering. It will try again in a minute.</p> : (
        <>
          <p>
            Warmest at <S id={view.hot[0]} />, <b className="num">{view.hot[1].tempC!.toFixed(1)}°C</b>; coolest at <S id={view.cool[0]} />, <b className="num">{view.cool[1].tempC!.toFixed(1)}°C</b>.{" "}
            {view.wet.length ? <>Raining at {view.wet.length} {view.wet.length === 1 ? "station" : "stations"}, hardest at <S id={view.wet[0][0]} />.</> : view.gauged ? "No rain at any station." : "Rain is not being measured right now."}
            {view.heat && ` Heat stress: ${view.heat.toLowerCase()}.`}
          </p>
          <div className="codes" style={{ gap: 8 }}>
            <button className="btn sm" onClick={() => set({ layer: "heat" })}>Show temperatures on the map</button>
            <button className="btn sm" onClick={() => set({ layer: "rain", view: "island" })}>Show rain</button>
          </div>
          <p className="source num">{w.source}{w.at && `, ${clockAt(w.at, meta.timezone)}`}{w.state === "stale" && " (old reading)"}{c?.psi !== undefined && `. Air quality: PSI ${c.psi}`}{c?.uv !== undefined && `, UV ${c.uv}`}</p>
        </>
      )}
    </section>
  );
}

const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
/** Three stops a day, the same for everyone, swapped for ones with a roof where it is raining. */
export function PlacesForNow({ picks }: { picks: { id: string; name: string; hook: string; indoor: boolean; eat?: string }[] }) {
  const { meta } = useCity(), now = useNow(meta.timezone, 600_000), w = useApp((s) => s.live?.weather.data?.stations);
  const raining = (id: string) => (w?.[id]?.rainMm ?? 0) > 0;
  const three = now ? [...picks].sort((a, b) => hash(now.iso + a.id) - hash(now.iso + b.id)).filter((p) => !raining(p.id) || p.indoor).slice(0, 3) : [];
  if (!picks.length) return null;
  return (
    <section className="section" style={{ minHeight: 220 }}>
      <h2 className="h2">Three stops to try today</h2>
      <ul className="rows">
        {three.map((p) => (
          <li key={p.id}>
            <div className="row"><Link href={`/${meta.id}/${p.id}`} scroll={false} style={{ fontWeight: 700 }}>{p.name}</Link>{w?.[p.id]?.tempC !== undefined && <span className="small muted num">{Math.round(w[p.id].tempC!)}°{raining(p.id) ? ", raining, but there is a roof" : ""}</span>}</div>
            <p className="small">{p.hook}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TodayFact({ facts, timeline, names }: { facts: Fact[]; timeline: { date: string; title: string; body: string }[]; names: Names }) {
  const { meta } = useCity(), now = useNow(meta.timezone, 600_000);
  if (!now) return null;
  const f = facts[hash(now.iso) % facts.length];
  const day = timeline.find((t) => t.date.slice(5) === now.iso.slice(5));
  return (
    <section className="section">
      <h2 className="h2">{day ? `On this day in ${day.date.slice(0, 4)}` : "Worth knowing"}</h2>
      <p>{day ? day.body : f.text}</p>
      {!day && <p className="small">{f.stations?.map((s) => names[s] && <Link key={s} href={`/${meta.id}/${s}`} scroll={false} style={{ marginRight: 12 }}>{names[s]}</Link>)}<a href={f.source} target="_blank" rel="noreferrer" className="muted">Source</a></p>}
    </section>
  );
}
