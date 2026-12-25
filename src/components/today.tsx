"use client";
import Link from "next/link";
import { useMemo } from "react";
import { daysUntil, formatDate } from "@/lib/clock";
import { serviceDay } from "@/lib/lastTrain";
import { groupNotices } from "@/lib/notices";
import type { Fact, Future, Notice } from "@/lib/types";
import { useCity, useNow } from "@/state/city";
import { set, useApp } from "@/state/store";
import { Icon } from "./icons";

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
    <section className="section" style={{ gap: 6 }}>
      <h2 className="h2">{d > 1 ? `Opening in ${d} days` : d === 1 ? `Opening tomorrow${time ? ` at ${time}` : ""}` : d === 0 ? `Opening today${time ? ` at ${time}` : ""}` : `Open ${-d === 1 ? "since yesterday" : `for ${-d} days`}`}</h2>
      {f.stations?.length ? <p className="codes" style={{ gap: "4px 14px" }}>{f.stations.map((s) => names[s] && <Link key={s} className="linkish" href={`/${meta.id}/${s}`} scroll={false}>{names[s]}</Link>)}</p> : <p>{f.body}</p>}
    </section>
  );
}

/** Notices in force on a service day that change when trains run. */
export const lateNotice = (items: Notice[], iso: string, lines: string[]) => items.find((n) => n.hours === "later" && n.from <= iso && n.to >= iso && n.lines.some((l) => lines.includes(l)));

/** Folded away until asked for. The closed row names a change only if it affects today. */
export function NoticeList({ items }: { items: Notice[] }) {
  const { meta } = useCity(), now = useNow(meta.timezone, 60_000);
  if (!now) return null;
  const { iso } = serviceDay(now, meta), { today, soon, ongoing } = groupNotices(items, iso);
  const count = today.length + soon.length + ongoing.length;
  if (!count) return null;
  const day = (n: Notice) => formatDate(n.from, { day: "numeric", month: "long" });
  const groups: [string, Notice[]][] = [["Today", today], ...[...new Set(soon.map(day))].map((d): [string, Notice[]] => [`From ${d}`, soon.filter((n) => day(n) === d)]), ["Ongoing works", ongoing]];
  return (
    <details className="notices" data-today={today.length > 0 || undefined}>
      <summary>
        <Icon.notice />
        <span className="grow">
          <b>{count} {count === 1 ? "notice" : "notices"}</b>
          <span className="small hint">{today.length ? `Today: ${today[0].title}${today.length > 1 ? `, and ${today.length - 1} more` : ""}` : soon.length ? `Changes from ${day(soon[0])}` : "Ongoing works"}</span>
        </span>
        <Icon.chevron />
      </summary>
      {groups.filter(([, ns]) => ns.length).map(([label, ns]) => (
        <section key={label}>
          <h3 className="small muted">{label}</h3>
          <ul>
            {ns.map((n) => (
              <li key={n.id}>
                <details>
                  <summary><span className="grow">{n.title}</span><Icon.chevron /></summary>
                  <p className="small">{n.body} <a href={n.source} rel="noreferrer" target="_blank">Official notice</a></p>
                </details>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </details>
  );
}

/** One quiet line when trains run normally, a solid block when they do not. */
export function Service({ names }: { names: Names }) {
  const { meta, network } = useCity();
  const live = useApp((s) => s.live), a = live?.alerts;
  const at = clockAt(a?.at, meta.timezone);
  if (!a?.data || (a.state !== "live" && a.state !== "stale")) return (
    <section className="status">
      <p className="small muted">{live ? "Live train status is not connected." : "Waiting for live train status."} Check <a href="https://www.lta.gov.sg/content/ltagov/en/map/train.html" target="_blank" rel="noreferrer">LTA&rsquo;s train service page</a> before you rely on a line.</p>
    </section>
  );
  const { normal, alerts, messages } = a.data;
  const source = `${a.source}${at && `, ${at}`}${a.state === "stale" ? " (old reading)" : ""}`;
  const extra = messages.filter((m) => !alerts.some((x) => x.message === m.text)).slice(0, 3);
  return (
    <section className="status" data-bad={!normal || undefined}>
      <div className="status-head">
        {normal ? <Icon.check /> : <Icon.alert />}
        <h2>{normal ? "Trains running normally" : "Train disruption"}</h2>
        <span className="source num">{source}</span>
      </div>
      {(alerts.length > 0 || extra.length > 0) && (
        <ul className="status-body">
          {alerts.map((x, i) => (
            <li key={i}><b>{network?.line.get(x.line)?.name ?? x.line}</b>{x.stations.length > 0 && <>: {list(x.stations.map((s) => names[s] ?? s))}</>}<p className="small">{x.message}</p>
              {x.freeBus && <p className="small"><b>Free buses:</b> {x.freeBus}</p>}
              {x.shuttle && <p className="small"><b>Shuttle:</b> {x.shuttle}</p>}
            </li>
          ))}
          {extra.map((m) => <li key={m.at + m.text} className="small">{m.text} <span className="source">LTA, {clockAt(m.at, meta.timezone)}</span></li>)}
        </ul>
      )}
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
      <h2 className="h2">Weather at the stations</h2>
      {!w ? <p className="muted">Reading the weather stations.</p> : !view.hot ? <p className="muted">The weather sensors are not answering. It will try again in a minute.</p> : (
        <>
          <p>
            <b className="num">{view.cool[1].tempC!.toFixed(1)} to {view.hot[1].tempC!.toFixed(1)}°C</b>, warmest at <S id={view.hot[0]} />.{" "}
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
export type Pick = { id: string; name: string; hook: string; indoor: boolean };
/** Three stops a day, swapped for ones with a roof where it is raining. */
export function PlacesForNow({ picks }: { picks: Pick[] }) {
  const { meta } = useCity(), now = useNow(meta.timezone, 600_000), w = useApp((s) => s.live?.weather.data?.stations);
  const raining = (id: string) => (w?.[id]?.rainMm ?? 0) > 0;
  const three = now ? [...picks].sort((a, b) => hash(now.iso + a.id) - hash(now.iso + b.id)).filter((p) => !raining(p.id) || p.indoor).slice(0, 3) : [];
  if (!three.length) return null;
  return (
    <section className="section">
      <h2 className="h2">{three.length === 3 ? "Three stops" : "Stops"} to try today</h2>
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
