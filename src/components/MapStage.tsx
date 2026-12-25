"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapEngine, type Layer } from "@/engine/MapEngine";
import { makeLayouts } from "@/engine/layouts";
import { mix } from "@/engine/palette";
import { sky } from "@/lib/clock";
import { serviceDay } from "@/lib/lastTrain";
import { edgeBetween, isOpen } from "@/lib/network";
import { minutesFrom } from "@/lib/router";
import { get, set, useApp } from "@/state/store";
import { useCity, useNow } from "@/state/city";
import { makeChimes } from "@/lib/chimes";

export const sheetHeights = () => ({ peek: 134, half: Math.round(innerHeight * 0.48), full: Math.round(innerHeight * 0.93) });
export const engineRef: { current: MapEngine | null } = { current: null };

/** Sequential ramps: one hue, light to dark, readable on both skies. */
const HEAT: [number, string][] = [[24, "#ffe9b8"], [26, "#ffcf70"], [28, "#fba040"], [30, "#ec6a2c"], [32, "#cc3a22"], [34, "#98201f"], [36, "#650d1c"]];
export function heatColor(t: number) {
  const i = Math.max(0, Math.min(HEAT.length - 2, HEAT.findLastIndex(([x]) => x <= t))), [a, ca] = HEAT[i], [b, cb] = HEAT[i + 1];
  return mix(ca, cb, Math.max(0, Math.min(1, (t - a) / (b - a))));
}
export const rainColor = (mm: number) => (mm <= 0 ? "#d9e3ea" : mm < 1 ? "#8fc0ea" : mm < 3 ? "#4b8fd0" : "#1f5fa8");
export const crowdColor = { low: "#8fd0b4", moderate: "#f2b74b", high: "#c93b2b" } as const;

export function MapStage() {
  const { network, data, meta, asOf: today } = useCity();
  const s = useApp((x) => x);
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null), base = useRef<HTMLCanvasElement>(null), top = useRef<HTMLCanvasElement>(null);
  const engine = useRef<MapEngine | null>(null);
  const chimes = useRef<ReturnType<typeof makeChimes> | null>(null);
  const [tip, setTip] = useState<{ id: string; x: number; y: number } | null>(null);
  const [ready, setReady] = useState(0);
  const clock = useNow(meta.timezone, 20_000);
  const skyNow = s.sky && s.sky !== "auto" ? s.sky : clock ? sky(clock.minutes) : "day";

  const nightIso = clock && serviceDay(clock, meta).iso, kind = clock && serviceDay(clock, meta).kind;
  const night = useMemo(() => (nightIso && kind ? { kind, iso: nightIso, late: meta.lateNights[nightIso] } : undefined), [nightIso, kind, meta]);

  useEffect(() => { document.documentElement.dataset.sky = skyNow; }, [skyNow]);

  useEffect(() => {
    if (!network || !data || !box.current || !today) return;
    let alive = true;
    const start = () => {
      if (!alive || !box.current) return;
      const cur = get();
      const e = new MapEngine(box.current, base.current!, top.current!, network, makeLayouts(network, data.diagram, data.land), {
        view: cur.view, origin: cur.origin, date: cur.date ?? today, today, showFuture: cur.showFuture, sky: skyNow, lang: cur.lang,
        layer: { kind: "none" }, rain: [], trains: cur.trains, quiet: false, night,
      }, getComputedStyle(document.body).fontFamily, meta.timezone, {
        select: (id) => {
          const now = get();
          if (now.onPick) { if (id) now.onPick(id); return; }
          if (!id) return;
          if (now.view === "minutes" && now.origin !== id && isOpen(network.station.get(id)!, today)) set({ origin: id });
          router.push(`/${meta.id}/${id}`, { scroll: false });
        },
        hover: (id, x, y) => setTip(id ? { id, x, y } : null),
        arrive: (t, pan) => { if (get().sound) (chimes.current ??= makeChimes()).ring(t, pan); },
      });
      engine.current = e; engineRef.current = e;
      setReady((x) => x + 1);
    };
    // Names are drawn on canvas, so wait briefly for the typeface.
    Promise.race([document.fonts.load("600 12px " + getComputedStyle(document.documentElement).getPropertyValue("--font-mona")).catch(() => {}), new Promise((r) => setTimeout(r, 1200))]).then(start);
    return () => { alive = false; engine.current?.destroy(); engine.current = null; engineRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [network, data]);

  const layer = useMemo<Layer>(() => {
    const color: Record<string, string> = {}, text: Record<string, string> = {}, live = s.live;
    if (s.layer === "heat") for (const [id, w] of Object.entries(live?.weather.data?.stations ?? {})) if (w.tempC !== undefined) { color[id] = heatColor(w.tempC); text[id] = `${Math.round(w.tempC)}°`; }
    if (s.layer === "rain") for (const [id, w] of Object.entries(live?.weather.data?.stations ?? {})) if (w.rainMm !== undefined) { color[id] = rainColor(w.rainMm); if (w.rainMm > 0) text[id] = `${w.rainMm} mm`; }
    if (s.layer === "crowd") for (const [id, c] of Object.entries(live?.crowd.data ?? {})) { color[id] = crowdColor[c]; }
    return { kind: s.layer, color, text };
  }, [s.layer, s.live]);

  const route = useMemo(() => {
    if (!s.route || !network) return undefined;
    const edges = new Set<string>();
    for (const l of s.route.legs) for (let i = 1; i < l.stations.length; i++) { const e = edgeBetween(network, l.line, l.stations[i - 1], l.stations[i]); if (e) edges.add(e.key); }
    return { edges, stations: s.route.legs.flatMap((l) => l.stations) };
  }, [s.route, network]);

  useEffect(() => {
    engine.current?.set({
      view: s.view, origin: s.origin, date: s.date ?? today, today, showFuture: s.showFuture, sky: skyNow, lang: s.lang, selected: s.selected, route,
      layer, rain: s.live?.weather.data?.rain ?? [], trains: s.trains && !s.date, marks: s.marks, you: s.you, focusLine: s.focusLine, hideNames: s.hideNames, night,
    });
  }, [ready, s.view, s.origin, s.date, today, s.showFuture, skyNow, s.lang, s.selected, route, layer, s.live, s.trains, s.marks, s.you, s.focusLine, s.hideNames, night]);

  // Travel time can only be measured from somewhere trains call.
  useEffect(() => { if (network && today && !isOpen(network.station.get(s.origin)!, today)) set({ origin: "city-hall" }); }, [network, today, s.origin]);

  const selected = s.selected, routeKey = route?.stations.join();
  const frame = () => {
    const e = engine.current;
    if (!e || get().onPick) return;
    if (route) e.fitStations(route.stations);
    else if (selected && s.view !== "minutes") e.focus(selected);
    else e.fit();
  };
  const reframe = useRef(frame);
  reframe.current = frame;
  // Keep the map centred in the part of the screen the sheet leaves free, on whatever it was showing.
  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    const place = () => {
      const phone = innerWidth <= 860, h = sheetHeights();
      e.setPadding(phone ? { left: 0, right: 0, top: 62, bottom: Math.min(h[s.sheet], h.half) + 56 } : { left: 420, right: 68, top: 92, bottom: 76 }, true);
      reframe.current();
    };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [ready, s.sheet]);
  useEffect(() => { const t = setTimeout(() => reframe.current(), 40); return () => clearTimeout(t); }, [ready, selected, routeKey, s.view]);

  const times = useMemo(() => (network && today && s.view === "minutes" ? minutesFrom(network, s.origin, today) : null), [network, today, s.view, s.origin]);
  const onKey = (ev: React.KeyboardEvent) => {
    const e = engine.current, d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[ev.key];
    if (!e) return;
    if (ev.key === "+" || ev.key === "=") e.zoom(1.4);
    else if (ev.key === "-") e.zoom(1 / 1.4);
    else if (ev.key === "0") e.fit();
    else if (d && !s.onPick) { const next = e.neighbour(s.selected ?? s.origin, d[0], d[1]); if (next) router.push(`/${meta.id}/${next}`, { scroll: false }); }
    else return;
    ev.preventDefault();
  };
  const name = tip && !s.hideNames ? network?.station.get(tip.id) : null;
  const sel = s.selected ? network?.station.get(s.selected)?.name : undefined;
  return (
    <div ref={box} className="map" data-ready={ready ? 1 : 0} tabIndex={0} role="application" onKeyDown={onKey} aria-label={`Map of ${meta.name}'s ${meta.system}. Arrow keys move between stations, plus and minus zoom.${sel ? ` Selected: ${sel}.` : ""}`}>
      <canvas ref={base} /><canvas ref={top} />
      {name && <div className="tip" style={{ left: tip!.x, top: tip!.y }}>{name.name}{times?.has(name.id) && name.id !== s.origin ? `, ${Math.round(times.get(name.id)!)} min` : ""}</div>}
    </div>
  );
}
