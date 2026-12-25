"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatDate } from "@/lib/clock";
import { fuzzyDate, isOpen } from "@/lib/network";
import type { Future, Milestone } from "@/lib/types";
import { useCity } from "@/state/city";
import { get, set } from "@/state/store";

type Moment = { date: string; label: string; title: string; body: string; stations: string[]; source: string; ahead: boolean };

/** Drag through the network's life. Everything after today is a plan, and drawn as one. */
export function Years({ past, future, names }: { past: Milestone[]; future: Future[]; names: Record<string, string> }) {
  const { network, meta, asOf: today } = useCity();
  const moments = useMemo<Moment[]>(() => [
    ...past.map((m) => ({ date: m.date, label: formatDate(m.date), title: m.title, body: m.body, stations: m.stations ?? [], source: m.source, ahead: false })),
    ...future.filter((f) => f.date).map((f) => ({ date: fuzzyDate(f.date), label: f.dateLabel ?? f.date!, title: f.title, body: f.body, stations: f.stations ?? [], source: f.source, ahead: true })),
  ].sort((a, b) => a.date.localeCompare(b.date)), [past, future]);
  const now = moments.findLastIndex((m) => m.date <= (today || "2026-12-25"));
  const [at, setAt] = useState<number | null>(null), [playing, setPlaying] = useState(false), ref = useRef<HTMLInputElement>(null);
  const i = at ?? now, m = moments[i];

  useEffect(() => { if (get().view !== "island" && get().view !== "loop") set({ view: "island" }); return () => set({ date: undefined, showFuture: false }); }, []);
  useEffect(() => { if (today) set({ date: m.date > today ? m.date : i === now ? today : m.date, showFuture: m.date > today, selected: undefined }); }, [m, i, now, today]);
  useEffect(() => {
    if (!playing) return;
    if (i >= moments.length - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setAt(i + 1), moments[i + 1].stations.length ? 1300 : 700);
    return () => clearTimeout(t);
  }, [playing, i, moments]);

  const stats = useMemo(() => {
    if (!network) return null;
    // Planned openings count from their announced date, so the total answers "if all goes to plan".
    const open = network.edges.filter((e) => e.trackFrom <= m.date);
    const st = m.date <= today ? network.stations.filter((s) => isOpen(s, m.date)).length : new Set([...network.stations.filter((s) => isOpen(s, today)).map((s) => s.id), ...open.flatMap((e) => [e.from, e.to])]).size;
    return { st, km: open.reduce((t, e) => t + e.km, 0) };
  }, [network, m, today]);

  return (
    <>
      <h1 className="display">{m.date.slice(0, 4)}</h1>
      <p className="num muted" style={{ marginTop: 4 }}>{stats ? `${stats.st} stations, about ${Math.round(stats.km)} km of line${m.ahead ? " if plans hold" : ""}` : "\u00a0"}</p>
      <input ref={ref} type="range" min={0} max={moments.length - 1} value={i} aria-label="Moment in the network's history" aria-valuetext={`${m.label}: ${m.title}`} onChange={(e) => { setPlaying(false); setAt(Number(e.target.value)); }} style={{ width: "100%", height: 44, accentColor: "var(--mark)", marginTop: 8 }} />
      <div className="row small muted num" style={{ marginTop: -6 }}><span>{moments[0].date.slice(0, 4)}</span><span>{moments[moments.length - 1].date.slice(0, 4)}</span></div>
      <div className="codes" style={{ gap: 8, marginTop: 12 }}>
        <button className="btn primary" onClick={() => { if (!playing && i >= moments.length - 1) setAt(0); else if (!playing && at === null) setAt(0); setPlaying(!playing); }}>{playing ? "Pause" : at === null || i >= moments.length - 1 ? "Play from the start" : "Play"}</button>
        <button className="btn" disabled={i === 0} onClick={() => { setPlaying(false); setAt(i - 1); }}>Earlier</button>
        <button className="btn" disabled={i >= moments.length - 1} onClick={() => { setPlaying(false); setAt(i + 1); }}>Later</button>
      </div>
      <article className="section" style={{ minHeight: 220 }} aria-live={playing ? "off" : "polite"}>
        <h2 className="display" style={{ fontSize: "1.375rem" }}>{m.title}</h2>
        <p className="small muted">{m.label}{m.ahead && ", planned"}</p>
        <p>{m.body}</p>
        {m.stations.length > 0 && <p className="small">{m.stations.filter((s) => names[s]).map((s, k) => <span key={s}>{k > 0 && ", "}<Link href={`/${meta.id}/${s}`} scroll={false}>{names[s]}</Link></span>)}</p>}
        <p className="source"><a href={m.source} target="_blank" rel="noreferrer">Source</a></p>
      </article>
    </>
  );
}
