"use client";
import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { formatDate, opening, serviceNow } from "@/lib/clock";
import { clockOf, serviceDay } from "@/lib/lastTrain";
import { isOpen } from "@/lib/network";
import { waysFrom } from "@/lib/services";
import { daysToShow, sheetFor, type Leaving } from "@/lib/sheet";
import { calls, minute } from "@/lib/timetable";
import type { Notice } from "@/lib/types";
import { useCity, useNow } from "@/state/city";
import { useApp } from "@/state/store";
import { Codes } from "./Codes";
import { lateNotice, NoticeList } from "./today";

const DAY = { weekday: "Weekday", sat: "Saturday", sun: "Sunday, holiday" };
/** Trains round a loop go to nowhere in particular. */
const round = (to: string) => /^(Loop|Clockwise|Anticlockwise)\b/.test(to);
const toward = (to: string) => (round(to) ? to[0].toLowerCase() + to.slice(1) : `to ${to}`);
const two = (m: number) => String(m).padStart(2, "0");

/** Every train of a day, one direction at a time. The station page answers "when is mine"; this is for looking around. */
export function Timetable({ id, opens, notices }: { id: string; opens?: string; notices: Notice[] }) {
  const { network, meta, asOf } = useCity(), now = useNow(meta.timezone, 15_000), alerts = useApp((s) => s.live?.alerts.data?.alerts);
  const [dayKey, setDay] = useState<string>(), [wayKey, setWay] = useState<string>(), [open, setOpen] = useState<number>(), [early, setEarly] = useState(false), [focus, setFocus] = useState<number>();
  const grid = useRef<HTMLDivElement>(null);
  const service = now && serviceDay(now, meta), iso = service?.iso, kind = service?.kind;
  const days = useMemo(() => (network && iso && kind ? daysToShow(network.timetable, meta, { iso, kind }) : []), [network, meta, iso, kind]);
  const day = days.find((d) => d.key === dayKey) ?? days.find((d) => d.today);
  // Another day is read as that day will be, with whatever has opened by then.
  const on = !day || day.today || day.iso < asOf ? asOf : day.iso;
  const ways = useMemo(() => (network && day && on ? waysFrom(network, id, day.kind, day.iso, on) : []), [network, id, day, on]);
  const way = ways.find((w) => `${w.line}:${w.next}` === wayKey) ?? ways[0];
  const sheet = useMemo(() => (network && day && way ? sheetFor(network, id, way, day, on) : undefined), [network, id, way, day, on]);

  if (!opens || (asOf && opens > asOf)) return <p className="note" style={{ marginTop: 16 }}>Not open yet.{opens && ` The first trains call here on ${opening(opens, meta.opensAt)}.`}</p>;
  if (!network || !now || !day) return <p className="muted" style={{ marginTop: 16, minHeight: 300 }}>Opening the timetable.</p>;

  const t = serviceNow(now), all = sheet?.hours.flatMap((h) => h.trains) ?? [], coming = day.today ? all.findIndex((x) => x.train.at >= t - 0.5) : -1;
  const gone = (i: number) => day.today && (coming < 0 || i < coming);
  // Hours already over fold away, unless the whole day is.
  const past = coming < 0 ? [] : (sheet?.hours.filter((h) => h.hour < Math.floor(all[coming].at / 60)) ?? []), folded = early ? [] : past;
  const skipped = folded.reduce((n, h) => n + h.trains.length, 0), stop = focus !== undefined && focus >= skipped ? focus : Math.max(coming, skipped, 0);
  const hit = way && alerts?.find((a) => a.line === way.line), extended = day.today && way && lateNotice(notices, day.iso, [way.line]);
  const clear = () => { setOpen(undefined); setFocus(undefined); };
  const chip = (line: string) => { const l = network.line.get(line)!; return <Codes codes={[{ code: l.short, color: l.color }]} />; };

  // The whole grid is one stop for the Tab key; the arrows move inside it.
  const move = (e: KeyboardEvent) => {
    const i = Number((e.target as HTMLElement).dataset.i);
    if (Number.isNaN(i)) return;
    const hour = Math.floor(all[i].at / 60), near = (h?: { trains: Leaving[] }) => h?.trains.reduce((a, b) => (Math.abs((b.at % 60) - (all[i].at % 60)) < Math.abs((a.at % 60) - (all[i].at % 60)) ? b : a)).i;
    const row = sheet!.hours.findIndex((h) => h.hour === hour);
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "ArrowDown" ? near(sheet!.hours[row + 1]) : e.key === "ArrowUp" ? near(sheet!.hours[row - 1]) : e.key === "Home" ? skipped : e.key === "End" ? all.length - 1 : undefined;
    if (to === undefined || to < skipped || to >= all.length) return;
    e.preventDefault(); setFocus(to);
    grid.current?.querySelector<HTMLElement>(`[data-i="${to}"]`)?.focus();
  };

  return (
    <>
      <div className="picks" role="group" aria-label="Day" style={{ gridTemplateColumns: "repeat(3, auto)", marginTop: 16 }}>
        {days.map((d) => <button key={d.key} aria-pressed={d === day} onClick={() => { setDay(d.key); clear(); }}>{d.key === d.kind ? DAY[d.kind] : formatDate(d.key, { day: "numeric", month: "long" })}</button>)}
      </div>
      <div className="picks" role="group" aria-label="Direction" style={{ marginTop: 8 }}>
        {ways.map((w) => <button key={`${w.line}:${w.next}`} aria-pressed={w === way} onClick={() => { setWay(`${w.line}:${w.next}`); clear(); }}>{chip(w.line)}<span>{w.board}</span></button>)}
      </div>
      {!sheet || !way ? <p className="note" style={{ marginTop: 20 }}>No trains are listed for this day.</p> : (
        <section className="section">
          <h2 className="h2">{all.length} trains{round(sheet.to) ? `, ${toward(sheet.to)}` : ` towards ${sheet.to}`}</h2>
          {hit && <p className="note"><b>{network.line.get(hit.line)!.name} has a disruption.</b> Do not count on these times.</p>}
          {extended && <p className="note"><b>Trains run later than this tonight.</b> These are the usual times. {extended.body}</p>}
          <p className="small muted">{coming >= 0 && <>The next train is <span className="tt-next">{clockOf(all[coming].at)}</span>. </>}{day.today && coming < 0 && "Today’s trains have finished. "}Pick a minute to see where that train stops.</p>
          {sheet.marks.length > 0 && <ul className="small tt-key"><li className="muted">With a letter:</li>{sheet.marks.map((m) => <li key={m.mark}><b>{m.mark}</b> {toward(m.to)}</li>)}</ul>}
          {past.length > 0 && <button className="linkish small" style={{ justifySelf: "start", minHeight: 32 }} aria-expanded={early} onClick={() => { setEarly(!early); clear(); }}>{early ? "Hide earlier trains" : `Show earlier trains, from ${clockOf(all[0].at)}`}</button>}
          <div className="tt" ref={grid} onKeyDown={move}>
            {sheet.hours.filter((h) => !folded.includes(h)).map((h) => {
              const shown = h.trains.find((x) => x.i === open);
              return (
                <Fragment key={h.hour}>
                  <h3 className="tt-hour"><span className="sr">From </span>{two(h.hour % 24)}<span className="sr">:00</span></h3>
                  <ul className="tt-row">
                    {h.trains.map((x) => {
                      const k = x.i;
                      return <li key={k}><button data-i={k} tabIndex={k === stop ? 0 : -1} aria-expanded={k === open} className={k === coming ? "next" : gone(k) ? "gone" : undefined} aria-label={`${clockOf(x.at)} ${toward(x.to)}${k === coming ? ", next train" : ""}`} onClick={() => { setFocus(k); setOpen(k === open ? undefined : k); }}>{two(x.at % 60)}{x.mark && <sup>{x.mark}</sup>}</button></li>;
                    })}
                  </ul>
                  {shown && <Calls id={id} x={shown} title={`${clockOf(shown.at)} ${toward(shown.to)}`} on={on} />}
                </Fragment>
              );
            })}
          </div>
          <p className="source">From LTA&rsquo;s timetable of {formatDate(network.timetable.accessed)}. Scheduled, not live: trains can run early or late.</p>
        </section>
      )}
      <NoticeList items={notices} />
    </>
  );
}

function Calls({ id, x, title, on }: { id: string; x: Leaving; title: string; on: string }) {
  const { network, meta } = useCity(), el = useRef<HTMLDivElement>(null);
  useEffect(() => { el.current?.scrollIntoView({ block: "nearest" }); }, [x]);
  const stops = calls(x.train).filter((c) => isOpen(network!.station.get(c.id)!, on));
  return (
    <div ref={el} className="tt-calls" role="region" aria-label={`Stops of the ${title}`}>
      <p><b>{title}</b></p>
      <ol className="small">
        {stops.map((c, i) => <li key={i}><span className="num">{clockOf(minute(c.at))}</span>{c.id === id ? <span>{network!.station.get(c.id)!.name}</span> : <Link href={`/${meta.id}/${c.id}`} scroll={false}>{network!.station.get(c.id)!.name}</Link>}</li>)}
      </ol>
    </div>
  );
}
