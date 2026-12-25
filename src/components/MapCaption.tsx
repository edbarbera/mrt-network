"use client";
import { useEffect, useState } from "react";
import { trainsAt, makeRuns, serviceState } from "@/lib/trains";
import { useMemo } from "react";
import { serviceDay } from "@/lib/lastTrain";
import { useCity, useNow } from "@/state/city";
import { useApp } from "@/state/store";
import { engineRef } from "./MapStage";

/** One line that says what you are looking at, because the picture changes meaning. */
export function MapCaption() {
  const { network, meta, asOf: today } = useCity();
  const view = useApp((s) => s.view), origin = useApp((s) => s.origin), date = useApp((s) => s.date), layer = useApp((s) => s.layer), trains = useApp((s) => s.trains), marks = useApp((s) => s.onPick), close = useApp((s) => !!s.route || !!s.focusLine || (!!s.selected && s.view !== "minutes"));
  const weather = useApp((s) => s.live?.weather);
  const now = useNow(meta.timezone, 5000);
  const [count, setCount] = useState(0);
  const day = now && serviceDay(now, meta), nightIso = day?.iso, kind = day?.kind;
  const runs = useMemo(() => (network && today && nightIso && kind ? makeRuns(network, today, { kind, iso: nightIso, late: meta.lateNights[nightIso] }) : null), [network, today, nightIso, kind, meta]);
  useEffect(() => { if (runs && now && network) setCount(trainsAt(network, runs, now).length); }, [runs, now, network]);
  if ((date && date !== today) || marks) return null;
  // Up close the title would sit on the names, but drawn trains still have to say what they are.
  if (close) return trains ? <div className="over caption close"><p className="small">Trains are drawn from the timetable, not tracked.</p></div> : null;
  const from = network?.station.get(origin)?.name;
  const title = { loop: "The Loop", island: "The Island", minutes: from ? `Minutes from ${from}` : "Minutes", depth: "Depth" }[view];
  const body = {
    loop: "The Circle Line closed in July 2026: thirty stations, one every 12 degrees, Bishan at noon.",
    island: "True positions and real track.",
    minutes: "Distance is travel time, including the first wait and changes. Tap any station to measure from there.",
    depth: "Drag to turn. Heights are stretched; where no depth is published, 18 m is drawn.",
  }[view];
  const st = runs && now ? serviceState(runs, now) : null;
  const at = weather?.at ? new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: meta.timezone }).format(new Date(weather.at)) : "";
  return (
    <div className="over caption" data-engine={engineRef.current ? 1 : 0}>
      <b>{title}</b>
      <p className={view === "depth" ? "small keep" : "small"}>{body}</p>
      {layer === "heat" || layer === "rain" ? <p className="small keep">{layer === "heat" ? "Air temperature" : "Rain in the last 5 minutes"} from NEA sensors{at ? `, ${at}` : ""}.</p>
        : trains && st && (st.running ? <p className="small num keep">{count} trains, drawn from the timetable.</p>
          : <p className="small num keep">The network is asleep. First trains in about {st.startsIn! >= 60 ? `${Math.floor(st.startsIn! / 60)} h ` : ""}{st.startsIn! % 60} min.</p>)}
    </div>
  );
}
