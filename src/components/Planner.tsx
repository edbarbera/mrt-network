"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { plate } from "@/engine/palette";
import { opening, serviceNow } from "@/lib/clock";
import { clockOf, duration, firstAlong, lastDeparture, latestTrip, minutesLeft, serviceDay, type Last } from "@/lib/lastTrain";
import { isOpen, km } from "@/lib/network";
import { assemble, fareCents, findRoute, type Route } from "@/lib/router";
import type { Notice } from "@/lib/types";
import { useCity, useNow } from "@/state/city";
import { set, useApp } from "@/state/store";
import { Codes } from "./Codes";
import { Leave, useWays, wayOut } from "./Exits";
import { Icon } from "./icons";
import { Ride } from "./Ride";
import { StationSearch } from "./StationSearch";
import { clockAt, lateNotice } from "./today";

export function Planner({ notices }: { notices: Notice[] }) {
  const { network, meta, asOf, today } = useCity(), q = useSearchParams();
  /** The place someone searched for, when it was not the station itself. */
  const [place, setPlace] = useState(q.get("for") ?? "");
  const [from, setFrom] = useState(q.get("from") ?? ""), [to, setTo] = useState(q.get("to") ?? "");
  const [few, setFew] = useState(false), [avoid, setAvoid] = useState<string[]>([]), [riding, setRiding] = useState(false), [near, setNear] = useState("");
  const now = useNow(meta.timezone, 15_000), live = useApp((s) => s.live);
  const name = (id: string) => network?.station.get(id)?.name ?? "";

  useEffect(() => {
    const u = new URL(location.href);
    for (const [k, v] of [["from", from], ["to", to], ["for", place]]) v ? u.searchParams.set(k, v) : u.searchParams.delete(k);
    history.replaceState(null, "", u);
  }, [from, to, place]);
  const out = wayOut(useWays(meta.id, !!to)[to], place, today);

  const { quick, easy } = useMemo(() => {
    if (!network || !asOf || !from || !to) return { quick: null, easy: null };
    const o = { iso: asOf, avoid: new Set(avoid) };
    return { quick: findRoute(network, from, to, o), easy: findRoute(network, from, to, { ...o, fewerChanges: true }) };
  }, [network, asOf, from, to, avoid]);
  const differs = quick && easy && easy.changes < quick.changes, wanted = few && differs ? easy : quick;

  // Late at night the quickest way may have finished while another still runs.
  const day = now && serviceDay(now, meta), iso = day?.iso, kind = day?.kind;
  const late = useMemo(() => {
    if (!network || !iso || !kind || !from || !to || !wanted) return null;
    const t = latestTrip(network, from, to, kind, iso, new Set(avoid));
    return t && t.route.minutes <= wanted.minutes * 2 + 15 ? { ...t, route: assemble(network, t.route.legs, asOf) } : null;
  }, [network, iso, kind, from, to, avoid, wanted, asOf]);
  const own = useMemo(() => (network && wanted && iso && kind ? lastDeparture(network, wanted, kind, iso) : null), [network, wanted, iso, kind]);
  const extended = iso && wanted ? lateNotice(notices, iso, wanted.legs.map((l) => l.line)) : undefined;
  const swapped = !!(now && own && late && !extended && minutesLeft(own.at, now) < 0 && minutesLeft(late.last.at, now) >= 0);
  const route = swapped ? late!.route : wanted;

  useEffect(() => { set({ route: route ?? undefined }); }, [route]);
  useEffect(() => () => set({ route: undefined }), []);

  const locate = () => {
    if (!network) return;
    setNear("Finding you");
    navigator.geolocation.getCurrentPosition((p) => {
      const here = { lat: p.coords.latitude, lng: p.coords.longitude };
      const best = network.stations.filter((s) => isOpen(s, asOf)).map((s) => ({ s, d: Math.min(...[s, ...s.exits].map((e) => km(here, e))) })).sort((a, b) => a.d - b.d)[0];
      set({ you: here });
      if (best.d > 15) return setNear(`You are ${Math.round(best.d).toLocaleString("en")} km from the nearest station, so pick one instead.`);
      setFrom(best.s.id); setNear(`${best.s.name} is ${best.d < 1 ? `${Math.round(best.d * 100) * 10} m` : `${best.d.toFixed(1)} km`} away in a straight line.`);
    }, () => setNear("Location is off for this site. Pick a station instead."), { timeout: 8000 });
  };

  const shut = network && asOf ? [from, to].map((id) => network.station.get(id)).find((s) => s && !isOpen(s, asOf)) : undefined, opens = shut?.stops.map((x) => x.opened).filter(Boolean).sort()[0];
  const badLines = new Set((live?.alerts.data?.alerts ?? []).map((a) => a.line));
  const hit = route?.legs.find((l) => badLines.has(l.line));
  return (
    <>
      <div className="stack" style={{ marginTop: 16, gap: 8 }}>
        <StationSearch label="From" placeholder="From" value={name(from)} onPick={setFrom} />
        <StationSearch label="To" placeholder="To" value={name(to)} onPick={(id, p) => { setTo(id); setPlace(p ?? ""); }} />
        <div className="codes" style={{ gap: 8 }}>
          <button className="btn sm" onClick={locate}><Icon.pin />Nearest to me</button>
          <button className="btn sm" disabled={!from && !to} onClick={() => { setFrom(to); setTo(from); setPlace(""); }}><Icon.swap />Swap</button>
        </div>
        <p className="small muted" role="status">{near}</p>
      </div>
      {from && to && from === to && <p style={{ marginTop: 16 }}>You are already there.</p>}
      {shut && <p className="note" style={{ marginTop: 16 }}><b>{shut.name} is not open yet.</b> {opens ? `The first passengers board on ${opening(opens, meta.opensAt)}.` : "No opening date is set."}</p>}
      {from && to && from !== to && network && asOf && !route && !shut && <p className="note" style={{ marginTop: 16 }}>No route between these stations{avoid.length ? " with that line left out" : ""}. {avoid.length > 0 && <button className="linkish" onClick={() => setAvoid([])}>Allow every line</button>}</p>}
      {!route && !(from && to) && <Suggestions pick={(a, b) => { setFrom(a); setTo(b); setPlace(""); }} />}
      {route && network && now && (riding ? <Ride route={route} out={out} onEnd={() => setRiding(false)} /> : (
        <>
          <Summary route={route} from={from} to={to} last={swapped ? late!.last : own} later={!swapped && late && own && late.last.at >= own.at + 10 ? late.last.at : undefined} swapped={swapped} extended={extended} />
          {hit && <div className="note" style={{ marginTop: 12 }}><b>{network.line.get(hit.line)!.name} has a disruption.</b> <button className="linkish" onClick={() => setAvoid([...avoid, hit.line])}>Route around it</button></div>}
          {avoid.length > 0 && <p className="small" style={{ marginTop: 8 }}>Leaving out {avoid.map((l) => network.line.get(l)!.name).join(", ")}. <button className="linkish" onClick={() => setAvoid([])}>Allow every line</button></p>}
          {differs && !swapped && <label style={{ display: "flex", gap: 10, minHeight: 44, alignItems: "center", cursor: "pointer" }}><input type="checkbox" checked={few} onChange={(e) => setFew(e.target.checked)} style={{ accentColor: "var(--mark)", width: 18, height: 18 }} />Fewer changes ({easy.changes ? easy.changes : "none"}, {Math.round(easy.minutes - quick.minutes)} min slower)</label>}
          <Legs route={route} />
          <Leave station={to} place={place} />
          <button className="btn primary" style={{ width: "100%", marginTop: 16 }} onClick={() => setRiding(true)}>Tell me when to alight</button>
        </>
      ))}
    </>
  );
}

function Suggestions({ pick }: { pick: (a: string, b: string) => void }) {
  const { network, asOf } = useCity();
  const rows = [["changi-airport", "bayfront", "Airport to Marina Bay"], ["orchard", "gardens-by-the-bay", "Shops to gardens"], ["little-india", "chinatown", "Two old quarters"], ["harbourfront", "botanic-gardens", "Sentosa side to the orchids"]].filter(([a, b]) => network?.station.has(a) && network.station.has(b));
  if (!network || !asOf || !rows.length) return null;
  return (
    <section className="section">
      <h2 className="h2">Trips people make</h2>
      <ul className="rows">{rows.map(([a, b, t]) => <li key={t} style={{ padding: 0 }}><button className="row" style={{ width: "100%", padding: "11px 0", minHeight: 44 }} onClick={() => pick(a, b)}><b>{t}</b><span className="small muted num">{Math.round(findRoute(network, a, b, { iso: asOf })?.minutes ?? 0)} min</span></button></li>)}</ul>
    </section>
  );
}

function Summary({ route, from, to, last, later, swapped, extended }: { route: Route; from: string; to: string; last: Last | null; /** when another way still works well after this one */ later?: number; swapped: boolean; extended?: Notice }) {
  const { network, meta, today } = useCity(), now = useNow(meta.timezone, 15_000), feed = useApp((s) => s.live?.weather), w = feed?.data?.stations;
  if (!network || !now) return null;
  const day = serviceDay(now, meta), left = last && minutesLeft(last.at, now), leg = route.legs[0];
  const first = firstAlong(network, leg.line, leg.stations, day.kind, day.iso), early = first !== null && serviceNow(now) < first;
  const cents = fareCents(network, route.km, today), a = w?.[from], b = w?.[to], end = network.station.get(to)!.name;
  const lta = <a href="https://www.lta.gov.sg/content/ltagov/en/map/train.html" target="_blank" rel="noreferrer">Check LTA</a>;
  const sky = !b ? "" : b.rainMm === undefined ? ". Rain is not being measured there right now." : b.rainMm > 0 ? " and raining. Take an umbrella." : b.forecast && /rain|shower|thunder/i.test(b.forecast) ? `, dry for now, with ${b.forecast.toLowerCase()} forecast.` : " and dry.";
  return (
    <section className="section" style={{ marginTop: 20 }}>
      {swapped && <p className="note"><b>The quickest way has finished for tonight.</b> This one still runs.</p>}
      <p className="display num">{Math.round(route.minutes)} min</p>
      <p className="num">{route.changes ? `${route.changes} ${route.changes === 1 ? "change" : "changes"}` : "No changes"}, {route.stops} {route.stops === 1 ? "stop" : "stops"}, {route.km.toFixed(1)} km{cents !== null && <>. About <b>S${(cents / 100).toFixed(2)}</b> by card for an adult</>}.</p>
      {b && (
        <p>
          {end} is <b className="num">{b.tempC !== undefined ? `${Math.round(b.tempC)}°` : "unmeasured"}</b>{sky}
          {(a?.rainMm ?? 0) > 0 && b.rainMm === 0 && " You leave the rain behind."}
          <span className="source num"> NEA{feed?.at && `, ${clockAt(feed.at, meta.timezone)}`}{feed?.state === "stale" && " (old reading)"}</span>
        </p>
      )}
      <p className="note num">
        {early ? <>Too early. The first train this way is around <b>{clockOf(first)}</b>.</>
          : extended ? <><b>Trains run later than usual tonight.</b> {last && <>This trip usually ends about {clockOf(last.at)}. </>}{extended.body} <a href={extended.source} target="_blank" rel="noreferrer">Official notice</a></>
          : !last ? <>No train is scheduled the whole way tonight. {lta} before you set out.</>
          : left! < 0 ? <>Too late for this trip tonight. The last train that makes it left about <b>{clockOf(last.at)}</b>.</>
          : <>Last train that makes this trip: about <b>{clockOf(last.at)}</b>{left! < 240 && <>, in {duration(left!)}</>}. {left! < 45 && <b style={{ color: "var(--bad)" }}>Go now rather than later. </b>}{later !== undefined && <>Another way works until about {clockOf(later)}. </>}</>}
      </p>
      <p className="source">Times include an average wait and walking between platforms. Last trains come from LTA&rsquo;s timetable. Leave a margin.</p>
    </section>
  );
}

function Legs({ route }: { route: Route }) {
  const { network, meta } = useCity();
  const [open, setOpen] = useState<number | null>(null);
  return (
    <ol style={{ marginTop: 20 }}>
      {route.legs.map((l, i) => {
        const line = network!.line.get(l.line)!, a = network!.station.get(l.stations[0])!, b = network!.station.get(l.stations[l.stations.length - 1])!, mid = l.stations.slice(1, -1);
        const code = (s: typeof a) => s.stops.find((x) => x.line === l.line)!.code;
        return (
          <li key={i} style={{ display: "grid", gridTemplateColumns: "22px 1fr", gap: "0 12px" }}>
            <span aria-hidden style={{ position: "relative" }}><i style={{ position: "absolute", left: 7, top: 12, bottom: -12, width: 8, background: line.color }} /><i style={dot} /></span>
            <div style={{ paddingBottom: 14 }}>
              <p><Link href={`/${meta.id}/${a.id}`} scroll={false} style={{ fontWeight: 700 }}>{a.name}</Link> <Codes codes={[{ code: code(a), color: line.color }]} /></p>
              <p className="small">{!i ? "Take the" : route.legs[i - 1].line === l.line ? "Change trains, staying on the" : "Change to the"} <b>{line.name}</b> {l.towards === a.id ? `loop that calls at ${network!.station.get(l.stations[1])!.name} first` : `towards ${network!.station.get(l.towards)?.name}`}</p>
              {line.shuttle && splits(line.shuttle, l.stations) && <p className="small muted">{line.shuttle.note}</p>}
              {mid.length ? <button className="linkish small" style={{ minHeight: 28 }} aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>{l.stations.length - 1} stops, {Math.round(l.minutes)} min</button> : <p className="small muted">1 stop, {Math.round(l.minutes)} min</p>}
              {open === i && <ul className="small" style={{ marginTop: 4 }}>{mid.map((id) => <li key={id} style={{ padding: "2px 0" }}>{network!.station.get(id)!.name}</li>)}</ul>}
            </div>
            <span aria-hidden style={{ position: "relative" }}><i style={dot} /></span>
            <p style={{ paddingBottom: i < route.legs.length - 1 ? 18 : 0 }}><Link href={`/${meta.id}/${b.id}`} scroll={false} style={{ fontWeight: 700 }}>{b.name}</Link> <span className="code" style={plate(line.color)}>{code(b)}</span></p>
          </li>
        );
      })}
    </ol>
  );
}
/** Does this leg run from the branch to somewhere past the point quiet-time trains turn back, or the reverse? */
const splits = (x: { from: string[]; to: string }, ids: string[]) => {
  const i = ids.indexOf(x.to);
  return i > 0 && i < ids.length - 1 && (x.from.includes(ids[0]) || x.from.includes(ids[ids.length - 1]));
};
const dot: React.CSSProperties = { position: "absolute", left: 3, top: 4, width: 16, height: 16, borderRadius: "50%", background: "var(--paper)", border: "3px solid var(--ink)", zIndex: 1 };
