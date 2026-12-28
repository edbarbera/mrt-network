import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cities } from "@/cities";
import { facts, lines, noticesAt, plan, stations, stories, timeline } from "@/cities/content";
import { Codes } from "@/components/Codes";
import { MapSync } from "@/components/MapSync";
import { StationMap } from "@/components/StationMap";
import { Places, StationActions, StationAlerts, StationNow, StationStamp, StationTrains } from "@/components/station";
import { formatDate } from "@/lib/clock";

type Props = { params: Promise<{ city: string; station: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(cities).flatMap((city) => stations(city).map((s) => ({ city, station: s.id })));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city, station } = await params, s = stations(city).find((x) => x.id === station);
  if (!s) return {};
  const story = stories(city).find((x) => x.id === station), codes = s.stops.map((x) => x.code).join(" ");
  return { title: `${s.name} station (${codes})`, description: story?.hook ?? `${s.name} on ${cities[city].name}'s ${cities[city].system}: trains, exits, weather and what is nearby.`, alternates: { canonical: `/${city}/${station}` } };
}

export default async function StationPage({ params }: Props) {
  const { city, station } = await params;
  const s = stations(city).find((x) => x.id === station);
  if (!s) notFound();
  const ls = lines(city), story = stories(city).find((x) => x.id === station);
  const opened = s.stops.filter((x) => x.opened).sort((a, b) => a.opened!.localeCompare(b.opened!));
  const soon = s.stops.filter((x) => !x.opened);
  const color = (id: string) => ls.find((l) => l.id === id)!.color;
  const mine = facts(city).filter((f) => f.stations?.includes(station));
  const past = timeline(city).filter((t) => t.stations?.includes(station) && t.stations.length <= 6);
  const own = noticesAt(city, s);
  const map = plan(city, s.id), inks = Object.fromEntries(ls.map((l) => [l.id, { short: l.short, color: l.color }]));
  const levels = [...new Set(s.stops.filter((x) => x.opened).map((x) => x.level))];
  return (
    <>
      <MapSync selected={s.id} />
      <div className="row" style={{ alignItems: "flex-start", gap: 16 }}>
        <div style={{ minWidth: 0 }}>
          <h1 className="display" style={{ fontSize: s.name.length > 13 ? "1.75rem" : "2.25rem", hyphens: "manual" }}>{s.name}</h1>
          <p style={{ margin: "8px 0 6px" }}><Codes codes={s.stops.filter((x) => x.opened).map((x) => ({ code: x.code, color: color(x.line) }))} /></p>
          <p className="muted">{[s.names.zh && <span key="zh" lang="zh">{s.names.zh}</span>, s.names.ta && <span key="ta" lang="ta">{s.names.ta}</span>].filter(Boolean).map((x, i) => <span key={i} style={{ marginRight: 12 }}>{x}</span>)}</p>
        </div>
        <StationStamp id={s.id} />
      </div>
      {story && <p style={{ fontSize: "1.0625rem", lineHeight: 1.4, marginTop: 14 }}>{story.hook}</p>}
      <StationActions id={s.id} opens={opened[0]?.opened} map={!!map} />
      <StationAlerts id={s.id} opens={opened[0]?.opened} />
      {opened.length > 0 && <StationTrains id={s.id} notices={own} opens={opened[0].opened} />}
      {map && <StationMap station={s.id} name={s.name} plan={map} lines={inks} />}
      <StationNow id={s.id} opens={opened[0]?.opened} />
      {story && story.see.length > 0 && <Places title="Get off for" items={story.see} filter />}
      {story && story.eat.length > 0 && <Places title="Eat" items={story.eat} />}
      {story?.origin && <section className="section"><h2 className="h2">The name</h2><p>{story.origin}</p></section>}
      <section className="section">
        <h2 className="h2">The station</h2>
        {story?.design && <p>{story.design}</p>}
        <ul className="rows">
          {opened.map((x) => <li key={x.code} className="row"><span><Codes codes={[{ code: x.code, color: color(x.line) }]} /> <Link href={`/${city}/line/${x.line.toLowerCase()}`} scroll={false}>{ls.find((l) => l.id === x.line)!.name}</Link></span><span className="small muted">{formatDate(x.opened!)}</span></li>)}
          {soon.map((x) => <li key={x.code + x.line} className="row"><span>{x.code}, {ls.find((l) => l.id === x.line)?.name}</span><span className="small muted">{x.expected ? `planned, ${x.expected}` : "planned, no date"}</span></li>)}
          {levels.length > 0 && <li className="row"><span>Platforms</span><span className="small muted">{levels.map((l) => (l === "at-grade" ? "at ground level" : l)).join(" and ")}{s.depthM ? `, ${s.depthM} m down` : ""}</span></li>}
        </ul>
        {mine.map((f) => <p key={f.text}>{f.text} <a className="small muted" href={f.source} target="_blank" rel="noreferrer">Source</a></p>)}
        {past.slice(0, 2).map((t) => <p key={t.title}><b>{formatDate(t.date, { year: "numeric", month: "long" })}.</b> {t.body}</p>)}
      </section>
      {s.exits.length > 0 && (
        <section className="section">
          <h2 className="h2">Exits</h2>
          <ul className="codes" style={{ gap: 6 }}>
            {s.exits.map((e, i) => <li key={i}><a className="pill" style={{ padding: "7px 11px", fontSize: ".8125rem", color: "var(--ink)", display: "block" }} target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${e.lat},${e.lng}`}>{e.code}<span className="sr"> on Google Maps</span></a></li>)}
          </ul>
          <p className="source">Opens each exit in Google Maps. Positions from LTA.</p>
        </section>
      )}
      {story && <details className="section"><summary className="small muted" style={{ cursor: "pointer" }}>Sources for this page</summary><ul className="small">{story.sources.map((u) => <li key={u} style={{ overflowWrap: "anywhere" }}><a href={u} target="_blank" rel="noreferrer">{u.replace(/^https?:\/\/(www\.)?/, "")}</a></li>)}</ul></details>}
    </>
  );
}
