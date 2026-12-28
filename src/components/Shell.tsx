"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { CityMeta } from "@/cities";
import type { View } from "@/engine/layouts";
import { CityProvider, useCity } from "@/state/city";
import { get, memory, set, useApp, type LayerKind, type Lang } from "@/state/store";
import { Icon, Mark } from "./icons";
import { engineRef, MapStage, sheetHeights } from "./MapStage";
import { MapCaption } from "./MapCaption";
import { Model } from "./Model";

const VIEW_LABEL: Record<View, string> = { loop: "Loop", island: "Island", minutes: "Minutes", depth: "Depth" };
const LANGS: Record<Lang, string> = { en: "English", zh: "中文", ms: "Melayu", ta: "தமிழ்" };

export function Shell({ city, children }: { city: CityMeta; children: React.ReactNode }) {
  return <CityProvider meta={city}><Frame>{children}</Frame></CityProvider>;
}

function Frame({ children }: { children: React.ReactNode }) {
  const { meta } = useCity();
  const path = usePathname();
  useLive(meta.id);
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("view") as View | null;
    const view = q && q in VIEW_LABEL ? q : undefined;
    if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js").catch(() => {});
    set({ lang: memory.read<Lang>("lang", "en"), sky: memory.read("sky", "auto"), ...(view ? { view } : {}), ...(view === "minutes" && get().selected ? { origin: get().selected } : {}) });
  }, []);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => { scroll.current?.scrollTo(0, 0); if (get().sheet === "peek") set({ sheet: "half" }); }, [path]);
  const at = path.split("/")[2] ?? "";
  const tabs = [
    { href: `/${meta.id}`, label: "Today", icon: Icon.today, on: !["plan", "years", "album", "play"].includes(at) },
    { href: `/${meta.id}/plan`, label: "Plan", icon: Icon.plan, on: at === "plan" },
    { href: `/${meta.id}/years`, label: "Years", icon: Icon.years, on: at === "years" },
    { href: `/${meta.id}/album`, label: "Album", icon: Icon.album, on: at === "album" },
    { href: `/${meta.id}/play`, label: "Play", icon: Icon.play, on: at === "play" },
  ];
  return (
    <div className="stage">
      <MapStage />
      <MapCaption />
      <Tools />
      <Views />
      <Sheet>
        <header className="sheet-head">
          <Link href={`/${meta.id}`} className="logo"><Mark />Alight</Link>
          <span className="city">{meta.name}</span>
        </header>
        <nav className="tabs" aria-label="Sections">
          {tabs.map((t) => <Link key={t.href} href={t.href} scroll={false} aria-current={t.on ? "page" : undefined}><t.icon />{t.label}</Link>)}
        </nav>
        <main className="scroll" ref={scroll}>{children}</main>
      </Sheet>
      <Model />
    </div>
  );
}

/** On a phone the sheet drags between three heights; on a desk it is simply the left column. */
function Sheet({ children }: { children: React.ReactNode }) {
  const snap = useApp((s) => s.sheet);
  const el = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null), dragged = useRef(false);
  const apply = (h: number) => document.documentElement.style.setProperty("--sheet-h", `${h}px`);
  useEffect(() => { const f = () => apply(sheetHeights()[snap]); f(); addEventListener("resize", f); return () => removeEventListener("resize", f); }, [snap]);
  return (
    <div className="sheet-wrap" data-snap={snap} ref={el}>
      <div className="sheet">
        <button className="grab" aria-label={snap === "full" ? "Shrink panel" : "Expand panel"}
          onPointerDown={(e) => { dragged.current = false; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { y: e.clientY, h: el.current!.offsetHeight, moved: false }; el.current!.dataset.drag = ""; }}
          onPointerMove={(e) => { const d = drag.current; if (!d) return; if (Math.abs(e.clientY - d.y) > 4) d.moved = true; apply(Math.min(innerHeight * 0.95, Math.max(120, d.h + d.y - e.clientY))); }}
          onPointerUp={() => {
            const d = drag.current, h = el.current!.offsetHeight; drag.current = null; delete el.current!.dataset.drag;
            dragged.current = !!d?.moved;
            if (!d?.moved) return;
            const near = Object.entries(sheetHeights()).sort((a, b) => Math.abs(a[1] - h) - Math.abs(b[1] - h))[0][0] as "peek" | "half" | "full";
            apply(sheetHeights()[near]); set({ sheet: near });
          }}
          onClick={() => { if (dragged.current) { dragged.current = false; return; } set({ sheet: snap === "full" ? "half" : snap === "half" ? "full" : "half" }); }} />
        {children}
      </div>
    </div>
  );
}

function Views() {
  const view = useApp((s) => s.view), selected = useApp((s) => s.selected);
  const pick = (v: View) => { set({ view: v, ...(v === "minutes" && selected ? { origin: selected } : {}) }); const u = new URL(location.href); u.searchParams.set("view", v); history.replaceState(null, "", u); };
  return (
    <div className="over views" data-over-map>
      <div className="seg" role="group" aria-label="How the map is drawn">
        {(["loop", "island", "minutes", "depth"] as View[]).map((v) => { const I = Icon[v]; return <button key={v} aria-pressed={view === v} onClick={() => pick(v)}><I />{VIEW_LABEL[v]}</button>; })}
      </div>
    </div>
  );
}

function Tools() {
  const { meta } = useCity();
  const [open, setOpen] = useState(false);
  const layer = useApp((s) => s.layer), lang = useApp((s) => s.lang), sound = useApp((s) => s.sound), trains = useApp((s) => s.trains), sky = useApp((s) => s.sky), crowd = useApp((s) => s.live?.crowd.state);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("pointerdown", away); addEventListener("keydown", away);
    return () => { removeEventListener("pointerdown", away); removeEventListener("keydown", away); };
  }, [open]);
  const layers: [LayerKind, string][] = [["none", "Nothing extra"], ["heat", "Temperature"], ["rain", "Rain"], ["crowd", crowd === "off" || !crowd ? "Crowding (not connected)" : "Crowding"]];
  return (
    <div className="over tools" data-over-map>
      <div className="pop" ref={ref}>
        <div className="seg col">
          <button aria-label="Map settings" aria-expanded={open} aria-pressed={open} onClick={() => setOpen(!open)}><Icon.layers /></button>
          <button aria-label={sound ? "Stop the network's music" : "Hear the network: a note for every arrival"} title="Hear the network" aria-pressed={sound} onClick={() => set({ sound: !sound, trains: true })}>{sound ? <Icon.sound /> : <Icon.mute />}</button>
        </div>
        {open && (
          <div className="menu">
            <fieldset><legend>Show at each station</legend>
              {layers.map(([k, l]) => <label key={k}><input type="radio" name="layer" checked={layer === k} disabled={k === "crowd" && (!crowd || crowd === "off")} onChange={() => set({ layer: k })} />{l}</label>)}
            </fieldset>
            <label><input type="checkbox" checked={trains} onChange={(e) => set({ trains: e.target.checked })} />Trains (from the timetable)</label>
            <fieldset><legend>Station names</legend>
              <div className="row" style={{ flexWrap: "wrap", gap: 0, justifyContent: "flex-start", columnGap: 16 }}>
                {meta.langs.map((l) => <label key={l}><input type="radio" name="lang" checked={lang === l} onChange={() => { set({ lang: l }); memory.write("lang", l); }} /><span lang={l}>{LANGS[l]}</span></label>)}
              </div>
            </fieldset>
            <fieldset><legend>Sky</legend>
              <div className="row" style={{ flexWrap: "wrap", gap: 0, justifyContent: "flex-start", columnGap: 16 }}>
                {([["auto", `As in ${meta.name} now`], ["day", "Day"], ["night", "Night"]] as const).map(([k, l]) => <label key={k}><input type="radio" name="sky" checked={sky === k} onChange={() => { set({ sky: k }); memory.write("sky", k); }} />{l}</label>)}
              </div>
            </fieldset>
          </div>
        )}
      </div>
      <div className="seg col zoom">
        <button aria-label="Zoom in" onClick={() => engineRef.current?.zoom(1.5)}><Icon.plus /></button>
        <button aria-label="Zoom out" onClick={() => engineRef.current?.zoom(1 / 1.5)}><Icon.minus /></button>
        <button aria-label="Show the whole network" onClick={() => engineRef.current?.fit()}><Icon.fit /></button>
      </div>
    </div>
  );
}

function useLive(city: string) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, stop = false, busy = false;
    // One request and one timer at a time, however often the tab is left and returned to.
    const pull = async (next = 60_000) => {
      if (busy) return;
      clearTimeout(timer);
      if (!document.hidden) {
        busy = true;
        try { const r = await fetch(`/api/live/${city}`); const live = r.ok ? await r.json() : null; if (live?.weather && !stop) set({ live }); } catch { /* offline: keep the last reading, its time is shown */ }
        busy = false;
      }
      if (!stop) timer = setTimeout(pull, next);
    };
    pull(14_000);
    const wake = () => { if (!document.hidden) pull(); };
    document.addEventListener("visibilitychange", wake);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener("visibilitychange", wake); };
  }, [city]);
}
