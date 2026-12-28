"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { changeMinutes, waitMinutes, type Route } from "@/lib/router";
import { edgeBetween } from "@/lib/network";
import { useCity } from "@/state/city";
import { set } from "@/state/store";
import { Codes } from "./Codes";

type Step = { station: string; line: string; at: number; alight: boolean; change?: string; last: boolean };

/**
 * Counts you down to your stop. There is no signal to follow underground, so it runs on timetable
 * minutes from the moment you say the doors closed, and one tap corrects it at any station.
 */
export function Ride({ route, out, onEnd }: { route: Route; /** which exit to take at the end, in words */ out?: string; onEnd: () => void }) {
  const { network } = useCity();
  const steps = useMemo<Step[]>(() => {
    const n = network!, out: Step[] = [];
    let t = 0;
    route.legs.forEach((l, i) => {
      if (i) t += changeMinutes(n, l.stations[0], route.legs[i - 1].line, l.line) + waitMinutes(n, l.line);
      l.stations.forEach((id, k) => {
        if (k) t += edgeBetween(n, l.line, l.stations[k - 1], id)!.minutes;
        const end = k === l.stations.length - 1;
        if (k || !i) out.push({ station: id, line: l.line, at: t, alight: end, change: end ? route.legs[i + 1]?.line : undefined, last: end && i === route.legs.length - 1 });
      });
    });
    return out;
  }, [route, network]);
  const [zero, setZero] = useState<number | null>(null), [now, setNow] = useState(() => Date.now()), [awake, setAwake] = useState(true);
  const audio = useRef<AudioContext | null>(null), warned = useRef(new Set<number>()), heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  useEffect(() => {
    if (zero === null) return;
    let lock: { release: () => Promise<void> } | null = null, off = false;
    const take = () => { if (!document.hidden) (navigator as unknown as { wakeLock?: { request: (k: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen").then((l) => { if (off) l.release(); else { lock = l; setAwake(true); } }).catch(() => setAwake(false)) ?? setAwake(false); };
    take(); document.addEventListener("visibilitychange", take);
    return () => { off = true; lock?.release(); document.removeEventListener("visibilitychange", take); };
  }, [zero]);

  const min = zero === null ? 0 : (now - zero) / 60000;
  const here = zero === null ? 0 : Math.max(0, steps.findLastIndex((s) => s.at <= min + 0.15));
  const next = steps[Math.min(steps.length - 1, here + 1)], goal = steps.findIndex((s, i) => i > here && s.alight), target = steps[goal === -1 ? steps.length - 1 : goal];
  const stops = goal === -1 ? 0 : goal - here, name = (id: string) => network!.station.get(id)!.name, done = here === steps.length - 1;

  useEffect(() => { set({ selected: undefined }); }, []);
  useEffect(() => {
    if (zero === null || stops !== 1 || warned.current.has(goal)) return;
    warned.current.add(goal);
    navigator.vibrate?.([300, 120, 300]);
    const c = audio.current;
    if (c) [0, 0.28].forEach((d, i) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = i ? 659 : 880; g.gain.setValueAtTime(0.0001, c.currentTime + d); g.gain.exponentialRampToValueAtTime(0.3, c.currentTime + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + d + 0.7); o.connect(g).connect(c.destination); o.start(c.currentTime + d); o.stop(c.currentTime + d + 0.75); });
  }, [stops, goal, zero]);

  const begin = (at = 0) => { audio.current ??= new AudioContext(); void audio.current.resume(); if (at) warned.current.clear(); setZero(Date.now() - at * 60000); setNow(Date.now()); };
  if (zero === null) return (
    <section className="section">
      <h2 className="display" style={{ fontSize: "1.5rem" }}>Board at {name(steps[0].station)}</h2>
      <p>Tap when the doors close. Your phone will sound and shake one stop before {name(target.station)}.</p>
      <button className="btn primary" onClick={() => begin()}>Doors have closed</button>
      <button className="btn" onClick={onEnd}>Back to the route</button>
      <p className="source">Runs on timetable minutes, not location, so it works underground. Keep this page open.</p>
    </section>
  );
  return (
    <section className="section" aria-live="polite">
      <h2 ref={heading} className="display" style={{ color: stops === 1 ? "var(--mark-ink)" : undefined }}>
        {done ? `You should be at ${name(steps[here].station)}` : stops === 1 ? `Alight next: ${name(target.station)}` : `${stops} stops to ${name(target.station)}`}
      </h2>
      {!done && <p className="num">Next station {name(next.station)}, in about {Math.max(0, Math.ceil(next.at - min))} min.{target.change && ` Then change to the ${network!.line.get(target.change)!.name}.`}</p>}
      {out && (done || (stops === 1 && !target.change)) && <p className="note"><b>{out}.</b></p>}
      {!awake && !done && <p className="note small">This browser may let the screen sleep, which stops the reminder. Keep it awake.</p>}
      <ol className="rows">
        {steps.map((s, i) => (
          <li key={i} style={{ padding: 0, opacity: i < here ? 0.5 : 1 }}>
            <button className="row" style={{ width: "100%", minHeight: 44, padding: "8px 0" }} onClick={() => begin(s.at)} aria-label={`I am at ${name(s.station)} now`}>
              <span style={{ fontWeight: s.alight || i === here ? 750 : 450 }}><Codes codes={[{ code: network!.station.get(s.station)!.stops.find((x) => x.line === s.line)!.code, color: network!.line.get(s.line)!.color }]} /> {name(s.station)}{s.change ? ", change" : s.last ? ", alight" : ""}</span>
              <span className="small muted num">{i === here ? "here" : i > here ? `${Math.max(0, Math.ceil(s.at - min))} min` : ""}</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="source">Out of step? Tap the station you are at.</p>
      <button className="btn" onClick={onEnd}>End ride</button>
    </section>
  );
}
