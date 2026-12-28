import { cityTime, type Sky } from "@/lib/clock";
import { isOpen, openStops, type Network } from "@/lib/network";
import { makeRuns, trainsAt, type Run, type ServiceNight, type Train } from "@/lib/trains";
import { placeLabels, plateOf, plateToPoint, platesTouch, type Box, type Dot, type LabelIn, type LabelOut, type Plate } from "./labels";
import { SHEET, UNITS_PER_MINUTE, type Layout, type Layouts, type View } from "./layouts";
import { inkOn, mix, palettes, type Palette } from "./palette";
import { N, type P } from "./polyline";

export type Layer = { kind: "none" | "heat" | "rain" | "crowd"; color?: Record<string, string>; text?: Record<string, string> };
export type Rain = { lat: number; lng: number; mm: number };
export type Padding = { top: number; right: number; bottom: number; left: number };
export type EngineState = {
  view: View; origin?: string; date: string; /** the real date: anything later is a plan and drawn hollow */ today: string; showFuture: boolean; sky: Sky; lang: "en" | "zh" | "ta" | "ms";
  selected?: string; route?: { edges: Set<string>; stations: string[] }; layer: Layer; rain: Rain[];
  trains: boolean; quiet: boolean; you?: { lat: number; lng: number }; marks?: Map<string, { color: string; label?: string }>;
  focusLine?: string; hideNames?: boolean; night?: ServiceNight;
};
type Cam = { x: number; y: number; k: number; yaw: number; pitch: number };
type Events = { select?: (id: string | null) => void; hover?: (id: string | null, x: number, y: number) => void; arrive?: (t: Train, pan: number) => void };

const MORPH_MS = 900;
const MEASURE = 40;
const TILT = { yaw: -0.3, pitch: 0.86 };
const out = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
const inOut = (t: number) => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Breaks a name into two balanced lines at a space. */
function split(t: string): [string, string] | undefined {
  if (t.length < 9 || !t.includes(" ")) return;
  let best = -1;
  for (let i = t.indexOf(" "); i >= 0; i = t.indexOf(" ", i + 1)) if (best < 0 || Math.abs(i - t.length / 2) < Math.abs(best - t.length / 2)) best = i;
  return [t.slice(0, best).trim(), t.slice(best).trim()];
}

export class MapEngine {
  private base: CanvasRenderingContext2D;
  private top: CanvasRenderingContext2D;
  private w = 0; private h = 0; private dpr = 1;
  private pad: Padding = { top: 0, right: 0, bottom: 0, left: 0 };
  private s: EngineState;
  private pal: Palette;
  private cur: { stations: Float32Array; edges: Float32Array; land: Float32Array };
  private from: { stations: Float32Array; edges: Float32Array; land: Float32Array };
  private to: Layout;
  private morph = 1; private morphStart = 0;
  private mood = { geo: 1, loop: 0, minutes: 0, depth: 0 };
  private moodFrom = { ...this.mood };
  private cam: Cam = { x: 0, y: 0, k: 2, yaw: 0, pitch: 0 };
  private camFrom: Cam | null = null; private camTo: Cam | null = null; private camStart = 0; private camMs = MORPH_MS;
  private labels = new Map<string, LabelOut>(); private labelKey = ""; private labelAlpha = 1;
  private widths = new Map<string, number>(); // width of a name in 1px type
  private rank = new Map<string, number>(); private tall = { up: 0, down: 0 }; private labelView = ""; private early = false;
  private tucked = new Set<string>(); // names out of the way until the camera rests
  private dirty = true; private raf = 0; private last = 0; private lastTop = 0;
  private runs: Run[] = []; private trains: Train[] = []; private dwelling = new Set<string>();
  private pointers = new Map<number, { x: number; y: number }>(); private moved = 0; private pinch = 0; private twist = 0;
  private hovered: string | null = null;
  private colors = new Map<string, string>();
  private kFit = 2; private lastWheel = 0; private rough = false;
  private fresh = new Map<string, number>(); // edge key -> time it appeared
  private reduced = false;
  /** Set while something covers the whole map. */
  paused = false;
  private off: (() => void)[] = [];

  constructor(private el: HTMLElement, baseEl: HTMLCanvasElement, topEl: HTMLCanvasElement, private n: Network, private l: Layouts, state: EngineState, private font: string, private tz: string, private on: Events) {
    this.base = baseEl.getContext("2d", { alpha: false })!;
    this.top = topEl.getContext("2d")!;
    this.s = state;
    this.pal = palettes[state.sky];
    this.to = this.layoutFor(state);
    this.cur = { stations: this.to.stations.slice(), edges: this.to.edges.slice(), land: this.to.land.slice() };
    this.from = { stations: this.to.stations.slice(), edges: this.to.edges.slice(), land: this.to.land.slice() };
    this.mood = this.moodFor(state.view); this.moodFrom = { ...this.mood };
    if (state.view === "depth") Object.assign(this.cam, TILT);
    this.runs = makeRuns(n, state.date, state.night);
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    this.reduced = mq.matches;
    const onMq = () => { this.reduced = mq.matches; };
    mq.addEventListener("change", onMq);
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(el);
    // A typeface that arrives late has other widths than the one that stood in for it.
    const typeset = () => { this.widths.clear(); this.tall = { up: 0, down: 0 }; this.labelKey = ""; this.dirty = true; };
    document.fonts.addEventListener("loadingdone", typeset);
    this.off.push(() => document.fonts.removeEventListener("loadingdone", typeset));
    this.off.push(() => mq.removeEventListener("change", onMq), () => ro.disconnect());
    this.resize(true);
    this.listen();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy() { cancelAnimationFrame(this.raf); this.off.forEach((f) => f()); }

  // ---- state -------------------------------------------------------------
  private layoutFor(s: EngineState): Layout {
    return s.view === "minutes" ? this.l.minutes(s.origin ?? "city-hall", s.date) : this.l.fixed[s.view];
  }
  private moodFor(v: View) {
    return { geo: v === "island" || v === "depth" ? 1 : 0, loop: v === "loop" ? 1 : 0, minutes: v === "minutes" ? 1 : 0, depth: v === "depth" ? 1 : 0 };
  }

  set(next: Partial<EngineState>) {
    const prev = this.s;
    this.s = { ...prev, ...next };
    const s = this.s;
    if (s.sky !== prev.sky) { this.pal = palettes[s.sky]; this.colors.clear(); }
    if (s.date !== prev.date || s.showFuture !== prev.showFuture) {
      const now = performance.now();
      if (s.date > prev.date) for (const e of this.n.edges) if (e.trackFrom > prev.date && e.trackFrom <= s.date) this.fresh.set(e.key, now);
    }
    if (s.date !== prev.date || s.night !== prev.night) this.runs = makeRuns(this.n, s.date, s.night);
    if (s.lang !== prev.lang || s.layer !== prev.layer || s.route !== prev.route || s.selected !== prev.selected || s.hideNames !== prev.hideNames || s.focusLine !== prev.focusLine || s.marks !== prev.marks) this.labelKey = "";
    if (s.view !== prev.view || (s.view === "minutes" && (s.origin !== prev.origin || s.date !== prev.date))) {
      this.to = this.layoutFor(s);
      this.from = { stations: this.cur.stations.slice(), edges: this.cur.edges.slice(), land: this.cur.land.slice() };
      this.moodFrom = { ...this.mood };
      this.morph = 0; this.morphStart = performance.now(); this.early = false;
      this.fit(this.to.bounds, MORPH_MS, s.view === "depth" ? TILT : { yaw: 0, pitch: 0 });
    }
    this.dirty = true;
  }

  setPadding(p: Partial<Padding>, refit = false) {
    this.pad = { ...this.pad, ...p }; this.labelKey = "";
    if (refit) this.fit(this.to.bounds, 500);
    this.dirty = true;
  }

  private resize(first = false) {
    const r = this.el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.w = r.width; this.h = r.height; this.dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [this.base, this.top]) { c.canvas.width = Math.round(this.w * this.dpr); c.canvas.height = Math.round(this.h * this.dpr); }
    this.labelKey = "";
    if (first) this.fit(this.to.bounds, 0);
    this.dirty = true;
  }

  // ---- camera ------------------------------------------------------------
  private middle(): P {
    return [this.pad.left + (this.w - this.pad.left - this.pad.right) / 2, this.pad.top + (this.h - this.pad.top - this.pad.bottom) / 2];
  }
  private frameFor(b: [number, number, number, number], angles?: { yaw: number; pitch: number }): Cam {
    const aim = this.camTo ?? this.cam, yaw = angles?.yaw ?? aim.yaw, pitch = angles?.pitch ?? aim.pitch;
    const w = Math.max(60, this.w - this.pad.left - this.pad.right - (this.s.view === "island" || this.s.view === "depth" ? 70 : 24)), h = Math.max(60, this.h - this.pad.top - this.pad.bottom - 32);
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)), bw = b[2] - b[0] || 1, bh = b[3] - b[1] || 1;
    const k = Math.min(w / (bw * c + bh * s), h / ((bw * s + bh * c) * Math.cos(pitch) + (pitch ? 30 : 0)));
    return { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, k: clamp(k, 0.7, 14), yaw, pitch };
  }
  fit(b: [number, number, number, number] = this.to.bounds, ms = 700, angles?: { yaw: number; pitch: number }) {
    const c = this.frameFor(b, angles);
    if (b === this.to.bounds) this.kFit = c.k;
    this.fly(c, ms);
  }
  private fly(c: Cam, ms: number) {
    if (this.reduced || ms === 0) { this.cam = c; this.camTo = null; this.dirty = true; return; }
    this.camFrom = { ...this.cam }; this.camTo = c; this.camStart = performance.now(); this.camMs = ms;
  }
  focus(id: string, zoom = 1) {
    const i = this.l.index.get(id);
    if (i === undefined) return;
    const k = Math.max(this.camTo?.k ?? this.cam.k, Math.min(9, this.kFit * 2.1 * zoom));
    const base = this.camTo ?? this.cam;
    this.fly({ ...base, x: this.to.stations[i * 3], y: this.to.stations[i * 3 + 1], k }, 700);
  }
  fitStations(ids: string[]) {
    const pts = ids.map((id) => this.l.index.get(id)).filter((i) => i !== undefined).map((i) => [this.to.stations[i! * 3], this.to.stations[i! * 3 + 1]]);
    if (!pts.length) return;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), m = 14;
    const c = this.frameFor([Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m]);
    this.fly({ ...c, k: Math.min(c.k, 8) }, 700);
  }
  zoom(f: number) { const c = this.camTo ?? this.cam; this.fly({ ...c, k: clamp(c.k * f, this.kFit * 0.6, 26) }, 260); }

  private project(x: number, y: number, z: number): P {
    const { cam } = this, [mx, my] = this.middle();
    const dx = x - cam.x, dy = y - cam.y, c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
    return [mx + (dx * c - dy * s) * cam.k, my + ((dx * s + dy * c) * Math.cos(cam.pitch) - z * Math.sin(cam.pitch)) * cam.k];
  }
  private unproject(sx: number, sy: number, cam = this.cam): P {
    const [mx, my] = this.middle(), rx = (sx - mx) / cam.k, ry = (sy - my) / cam.k / Math.cos(cam.pitch);
    const c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
    return [cam.x + rx * c + ry * s, cam.y - rx * s + ry * c];
  }
  /** Screen position of a station, for DOM callouts. */
  locate(id: string): P | null {
    const i = this.l.index.get(id);
    return i === undefined ? null : this.project(this.cur.stations[i * 3], this.cur.stations[i * 3 + 1], this.cur.stations[i * 3 + 2]);
  }

  // ---- input -------------------------------------------------------------
  private listen() {
    const el = this.el;
    const add = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => { el.addEventListener(k, f, o); this.off.push(() => el.removeEventListener(k, f, o)); };
    const spot = (e: PointerEvent | WheelEvent | MouseEvent): P => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    add("pointerdown", (e) => {
      if (e.button === 2 || (e.target as HTMLElement).closest("[data-over-map]")) return;
      el.setPointerCapture(e.pointerId);
      const [x, y] = spot(e);
      this.pointers.set(e.pointerId, { x, y }); this.moved = this.pointers.size > 1 ? 99 : 0; this.camTo = null; this.pinch = 0;
    });
    add("pointermove", (e) => {
      const [x, y] = spot(e), p = this.pointers.get(e.pointerId);
      if (!p) { if (e.pointerType === "mouse") this.hover(x, y); return; }
      const dx = x - p.x, dy = y - p.y;
      this.moved += Math.abs(dx) + Math.abs(dy);
      p.x = x; p.y = y;
      if (this.pointers.size === 1) {
        if (this.moved < 5) return;
        if (this.s.view === "depth" && !e.shiftKey) {
          this.cam.yaw += dx * 0.005; this.cam.pitch = clamp(this.cam.pitch - dy * 0.004, 0.15, 1.45);
        } else this.pan(dx, dy);
      } else {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        this.pan(dx / 2, dy / 2);
        if (this.pinch) this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / this.pinch);
        this.pinch = d;
      }
      this.dirty = true;
    });
    const up = (e: PointerEvent) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      this.pointers.delete(e.pointerId); this.pinch = 0;
      if (e.type === "pointerup" && this.moved < 6) this.on.select?.(this.pick(p.x, p.y, e.pointerType === "mouse" ? 16 : 26));
    };
    add("pointerup", up); add("pointercancel", up);
    add("pointerleave", () => this.setHover(null, 0, 0));
    add("wheel", (e) => {
      if ((e.target as HTMLElement).closest("[data-over-map]")) return;
      e.preventDefault(); this.camTo = null; this.lastWheel = performance.now();
      const [x, y] = spot(e);
      this.zoomAt(x, y, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016))); this.dirty = true;
    }, { passive: false });
    add("dblclick", (e) => { if ((e.target as HTMLElement).closest("[data-over-map]")) return; const [x, y] = spot(e); this.zoomAt(x, y, 1.7); this.dirty = true; });
  }
  private pan(dx: number, dy: number) {
    const { cam } = this, c = Math.cos(cam.yaw), s = Math.sin(cam.yaw), rx = dx / cam.k, ry = dy / cam.k / Math.cos(cam.pitch);
    cam.x -= rx * c + ry * s; cam.y -= -rx * s + ry * c;
    const [a, b, d, e] = this.to.bounds;
    cam.x = clamp(cam.x, a, d); cam.y = clamp(cam.y, b, e);
  }
  private zoomAt(x: number, y: number, f: number) {
    const before = this.unproject(x, y);
    this.cam.k = clamp(this.cam.k * f, this.kFit * 0.6, 26);
    const after = this.unproject(x, y);
    this.cam.x += before[0] - after[0]; this.cam.y += before[1] - after[1];
  }
  private pick(x: number, y: number, reach: number): string | null {
    let best: string | null = null, d = reach;
    this.n.stations.forEach((s, i) => {
      if (!this.shown(s.id)) return;
      const p = this.project(this.cur.stations[i * 3], this.cur.stations[i * 3 + 1], this.cur.stations[i * 3 + 2]);
      const q = Math.hypot(p[0] - x, p[1] - y);
      if (q < d) { d = q; best = s.id; }
    });
    if (best) return best;
    // Names are targets too.
    for (const [id, l] of this.labels) {
      const p = this.locate(id)!;
      if (!this.tucked.has(id) && plateToPoint(this.plate(l, p), x, y) < 4) return id;
    }
    return null;
  }
  private hover(x: number, y: number) { this.setHover(this.pick(x, y, 14), x, y); }
  private setHover(id: string | null, x: number, y: number) {
    if (id === this.hovered) return;
    this.hovered = id; this.el.style.cursor = id ? "pointer" : ""; this.on.hover?.(id, x, y);
  }
  /** The neighbour lying closest to a compass direction, for arrow keys. */
  neighbour(id: string, dx: number, dy: number): string | null {
    const from = this.locate(id);
    if (!from) return null;
    let best: string | null = null, score = 0.25;
    for (const e of this.n.touching.get(id) ?? []) {
      if (e.openFrom > this.s.date) continue;
      const o = e.from === id ? e.to : e.from, p = this.locate(o)!, vx = p[0] - from[0], vy = p[1] - from[1];
      const c = (vx * dx + vy * dy) / (Math.hypot(vx, vy) || 1);
      if (c > score) { score = c; best = o; }
    }
    return best;
  }

  // ---- drawing -----------------------------------------------------------
  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(64, now - this.last); this.last = now;
    if (document.hidden || this.paused || !this.w) return;
    if (this.morph < 1) {
      const raw = this.reduced ? 1 : clamp((now - this.morphStart) / MORPH_MS, 0, 1), e = inOut(raw);
      this.morph = raw;
      const mixInto = (a: Float32Array, f: Float32Array, t: Float32Array) => { for (let i = 0; i < a.length; i++) a[i] = f[i] + (t[i] - f[i]) * e; };
      mixInto(this.cur.stations, this.from.stations, this.to.stations); mixInto(this.cur.edges, this.from.edges, this.to.edges); mixInto(this.cur.land, this.from.land, this.to.land);
      const target = this.moodFor(this.s.view);
      for (const k of Object.keys(target) as (keyof typeof target)[]) this.mood[k] = this.moodFrom[k] + (target[k] - this.moodFrom[k]) * e;
      if (raw >= 1) this.labelKey = "";
      this.dirty = true;
    }
    if (this.camTo && this.camFrom) {
      const raw = clamp((now - this.camStart) / this.camMs, 0, 1), e = this.camMs === MORPH_MS ? inOut(raw) : out(raw), a = this.camFrom, b = this.camTo;
      const m = (p: number, q: number) => p + (q - p) * e;
      this.cam = { x: m(a.x, b.x), y: m(a.y, b.y), k: Math.exp(m(Math.log(a.k), Math.log(b.k))), yaw: m(a.yaw, b.yaw), pitch: m(a.pitch, b.pitch) };
      if (raw >= 1) { this.camTo = null; this.labelKey = ""; }
      this.dirty = true;
    }
    const goal = this.morph < 0.86 ? 0 : 1;
    if (this.labelAlpha !== goal) { this.labelAlpha = clamp(this.labelAlpha + Math.sign(goal - this.labelAlpha) * (dt / 160), 0, 1); this.dirty = true; }
    if (this.fresh.size) { for (const [k, t] of this.fresh) if (now - t > 1400) this.fresh.delete(k); this.dirty = true; }
    const busy = !!this.pointers.size || !!this.camTo || now - this.lastWheel < 200;
    if (busy) this.rough = true; else if (this.rough) { this.rough = false; this.labelKey = ""; this.dirty = true; }
    const moving = this.dirty;
    if (this.dirty) { this.dirty = false; this.drawBase(now); }
    const every = this.reduced ? 1000 : moving ? 0 : 32;
    if (moving || now - this.lastTop >= every) { this.lastTop = now; this.drawTop(now); }
  };

  private shown(id: string) {
    const s = this.n.station.get(id)!;
    return isOpen(s, this.s.date) || this.s.showFuture;
  }
  private color(line: string) {
    let c = this.colors.get(line);
    if (!c) { c = inkOn(this.n.line.get(line)!.color, this.pal.land, this.pal.dark ? 3 : 2.2); this.colors.set(line, c); }
    return c;
  }
  private poly(c: CanvasRenderingContext2D, ring: P[] | Float32Array) {
    if (ring instanceof Float32Array) for (let i = 0; i < ring.length; i += 2) { const p = this.project(ring[i], ring[i + 1], 0); i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }
    else ring.forEach((q, i) => { const p = this.project(q[0], q[1], 0); i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); });
    c.closePath();
  }
  private edgePath(c: CanvasRenderingContext2D, i: number, upto = 1) {
    const a = this.cur.edges, last = Math.max(1, Math.round((N - 1) * upto));
    for (let k = 0; k <= last; k++) { const j = (i * N + k) * 3, p = this.project(a[j], a[j + 1], a[j + 2]); k ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }
  }

  private drawBase(now: number) {
    const c = this.base, { pal, mood, s, cam } = this, k = cam.k;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.globalAlpha = 1; c.fillStyle = pal.sea; c.fillRect(0, 0, this.w, this.h);
    c.lineJoin = "round"; c.lineCap = "round";

    // Shoreline, as engravers draw it: lines of water following the coast.
    const coast = mix(pal.sea, pal.dark ? "#4f7ba8" : "#ffffff", 0.34);
    if (mood.geo > 0.02) {
      const rings = new Path2D();
      const trace = (r: P[] | Float32Array) => { const p = new Path2D(); this.poly(p as unknown as CanvasRenderingContext2D, r); rings.addPath(p); };
      trace(this.cur.land); this.l.others.forEach(trace);
      for (const [off, a] of [[13, 0.35], [8, 0.6], [3.5, 1]] as const) {
        const o = off * clamp(k / 2.2, 0.7, 2.4);
        c.globalAlpha = a * mood.geo; c.strokeStyle = coast; c.lineWidth = (o + 0.9) * 2; c.stroke(rings);
        c.globalAlpha = mood.geo; c.strokeStyle = pal.sea; c.lineWidth = o * 2; c.stroke(rings);
      }
      c.globalAlpha = mood.geo * (1 - mood.depth * 0.3); c.fillStyle = pal.land;
      for (const r of this.l.others) { c.beginPath(); this.poly(c, r); c.fill(); }
    }
    const under = mood.depth > 0.02;
    if (under) this.drawEdges(c, now, "under");
    c.globalAlpha = 1 - mood.depth * 0.62; c.fillStyle = pal.land; c.beginPath(); this.poly(c, this.cur.land); c.fill();
    if (mood.geo > 0.02) {
      c.globalAlpha = mood.geo * (1 - mood.depth * 0.5); c.fillStyle = pal.green;
      for (const g of this.l.green) { c.beginPath(); this.poly(c, g.ring); c.fill(); }
      c.fillStyle = pal.water;
      for (const r of this.l.water) { c.beginPath(); this.poly(c, r); c.fill(); }
    }
    if (mood.loop > 0.5) this.drawSheet(c, (mood.loop - 0.5) * 2);
    if (mood.minutes > 0.02) this.drawRings(c, mood.minutes);
    c.globalAlpha = 1;
    if (under) this.drawStems(c);
    this.drawEdges(c, now, under ? "over" : "all");
    this.drawStations(c);
    if (this.labelAlpha > 0) this.drawLabels(c);
    c.globalAlpha = 1;
  }

  private drawSheet(c: CanvasRenderingContext2D, a: number) {
    const [x0, y0, x1, y1] = SHEET, p = this.project(x0, y0, 0), q = this.project(x1, y1, 0), k = this.cam.k;
    const bite = 4.6 * k, w = q[0] - p[0], h = q[1] - p[1], nx = Math.round(w / bite / 2) * 2, ny = Math.round(h / bite / 2) * 2;
    c.fillStyle = this.pal.sea; c.globalAlpha = a;
    const r = bite * 0.27 * a;
    c.beginPath();
    for (let i = 0; i <= nx; i++) for (const y of [p[1], q[1]]) { const x = p[0] + (w * i) / nx; c.moveTo(x + r, y); c.arc(x, y, r, 0, 7); }
    for (let i = 1; i < ny; i++) for (const x of [p[0], q[0]]) { const y = p[1] + (h * i) / ny; c.moveTo(x + r, y); c.arc(x, y, r, 0, 7); }
    c.fill();
  }

  private ringNotes() { const far = this.to.minutes ? Math.max(30, ...this.to.minutes.values()) : 60; return Array.from({ length: Math.floor(far / 10) }, (_, i) => (i + 1) * 10); }

  private drawRings(c: CanvasRenderingContext2D, a: number) {
    const [mx, my] = this.project(0, 0, 0), top = this.ringNotes().length * 10;
    c.lineWidth = 1; c.font = `600 11px ${this.font}`; c.textAlign = "center"; c.textBaseline = "middle";
    for (let m = top; m >= 10; m -= 10) {
      const r = m * UNITS_PER_MINUTE * this.cam.k;
      c.globalAlpha = a; c.beginPath(); c.arc(mx, my, r, 0, 7);
      if ((m / 10) % 2 === 1) { c.fillStyle = this.pal.wash; c.fill(); } else { c.fillStyle = this.pal.land; c.fill(); }
      c.strokeStyle = this.pal.rule; c.stroke();
    }
    for (let m = 10; m <= top; m += 10) {
      const y = my + m * UNITS_PER_MINUTE * this.cam.k, t = `${m} min`, w = c.measureText(t).width + 10;
      c.fillStyle = this.pal.land; c.fillRect(mx - w / 2, y - 8, w, 16); c.fillStyle = this.pal.ink2; c.fillText(t, mx, y);
    }
  }

  /** Where stations keep their true places they crowd together, so tracks and dots grow more slowly with the zoom. */
  private lineWidth() {
    const k = this.cam.k, roomy = clamp(k * 1.75, 2.8, 10), tight = clamp(1.9 + k * 0.75, 2.8, 8.5);
    return tight + (roomy - tight) * this.mood.loop;
  }

  private drawEdges(c: CanvasRenderingContext2D, now: number, part: "all" | "under" | "over") {
    const { s, n } = this, w = this.lineWidth();
    for (const l of n.lines) {
      const groups: Record<"solid" | "dim" | "soon" | "plan", number[]> = { solid: [], dim: [], soon: [], plan: [] };
      n.edges.forEach((e, i) => {
        if (e.line !== l.id) return;
        if (part !== "all") { const z = this.cur.edges[(i * N + 7) * 3 + 2]; if ((z < -1) !== (part === "under")) return; }
        if (e.trackFrom > s.date) { if (s.showFuture) groups.soon.push(i); return; }
        const quiet = (s.route && !s.route.edges.has(e.key)) || (s.focusLine && s.focusLine !== l.id);
        (quiet ? groups.dim : groups.solid).push(i);
        if (!quiet && e.trackFrom > s.today) groups.plan.push(i);
      });
      const lw = l.mode === "lrt" ? w * 0.62 : w;
      const color = this.color(l.id);
      const stroke = (ids: number[], style: string, width: number) => {
        if (!ids.length) return;
        c.strokeStyle = style; c.lineWidth = width; c.beginPath();
        for (const i of ids) { const born = this.fresh.get(n.edges[i].key); this.edgePath(c, i, born ? out(clamp((now - born) / 1200, 0, 1)) : 1); }
        c.stroke();
      };
      c.setLineDash([]);
      c.globalAlpha = 1;
      stroke(groups.dim, mix(color, this.pal.land, 0.78), lw * 0.8);
      if (part !== "under") stroke(groups.solid, this.pal.land, lw + 2.4);
      stroke(groups.solid, part === "under" ? mix(color, this.pal.sea, 0.06) : color, lw);
      stroke(groups.plan, this.pal.land, lw * 0.42);
      c.setLineDash([lw * 0.4, lw * 1.9]); stroke(groups.soon, color, lw * 0.85); c.setLineDash([]);
    }
  }

  /** In Depth, a hairline drops from the surface to each platform. */
  private drawStems(c: CanvasRenderingContext2D) {
    c.globalAlpha = this.mood.depth * 0.5; c.strokeStyle = this.pal.ink2; c.lineWidth = 0.8; c.beginPath();
    this.n.stations.forEach((st, i) => {
      if (!this.shown(st.id)) return;
      const x = this.cur.stations[i * 3], y = this.cur.stations[i * 3 + 1], z = this.cur.stations[i * 3 + 2];
      if (Math.abs(z) < 0.5) return;
      const a = this.project(x, y, 0), b = this.project(x, y, z); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]);
    });
    c.stroke(); c.globalAlpha = 1;
  }

  private radius(id: string) {
    const st = this.n.station.get(id)!, w = this.lineWidth(), stops = openStops(st, this.s.date);
    const lines = new Set(stops.map((x) => x.line)).size;
    const lrt = stops.length > 0 && stops.every((x) => this.n.line.get(x.line)!.mode === "lrt");
    return lines > 1 ? w * 0.8 + 1.4 : lrt ? w * 0.24 : w * 0.34;
  }

  /** Radius of a station as drawn, outline included. */
  private dot(id: string) {
    const st = this.n.station.get(id)!, r = this.radius(id);
    if (this.s.marks?.get(id) || this.s.layer.color?.[id]) return Math.max(r, this.lineWidth() * 0.85) + 2.25;
    if (!isOpen(st, this.s.date)) return Math.max(1.8, r) + 0.5;
    return new Set(openStops(st, this.s.date).map((x) => x.line)).size > 1 ? r + clamp(this.cam.k * 0.25, 0.6, 1.3) : r;
  }

  private drawStations(c: CanvasRenderingContext2D) {
    const { s, pal } = this;
    const on = s.route && new Set(s.route.stations);
    this.n.stations.forEach((st, i) => {
      if (!this.shown(st.id)) return;
      const p = this.project(this.cur.stations[i * 3], this.cur.stations[i * 3 + 1], this.cur.stations[i * 3 + 2]);
      if (p[0] < -20 || p[1] < -20 || p[0] > this.w + 20 || p[1] > this.h + 20) return;
      const quiet = (on && !on.has(st.id)) || (s.focusLine && !st.stops.some((x) => x.line === s.focusLine));
      const r = this.radius(st.id), many = new Set(openStops(st, s.date).map((x) => x.line)).size > 1;
      const mark = s.marks?.get(st.id), tint = s.layer.color?.[st.id];
      c.globalAlpha = 1;
      if (mark || tint) {
        const q = Math.max(r, this.lineWidth() * 0.85) + 1.5;
        c.fillStyle = mark?.color ?? tint!; c.strokeStyle = pal.land; c.lineWidth = 1.5;
        c.beginPath(); c.arc(p[0], p[1], q, 0, 7); c.fill(); c.stroke();
        return;
      }
      if (!isOpen(st, s.date)) { c.strokeStyle = pal.ink2; c.fillStyle = pal.land; c.lineWidth = 1; c.beginPath(); c.arc(p[0], p[1], Math.max(1.8, r), 0, 7); c.fill(); c.stroke(); return; }
      c.fillStyle = pal.land; c.beginPath(); c.arc(p[0], p[1], r, 0, 7); c.fill();
      if (many) { c.strokeStyle = quiet ? pal.rule : pal.ink; c.lineWidth = clamp(this.cam.k * 0.5, 1.2, 2.6); c.stroke(); }
    });
  }

  private text(id: string) {
    const st = this.n.station.get(id)!, m = this.s.marks?.get(id)?.label ?? this.s.layer.text?.[id];
    const name = this.s.lang === "en" ? st.name : st.names[this.s.lang] ?? st.name;
    return m ? `${name}  ${m}` : name;
  }
  private labelSize() { return clamp(9.5 + (this.cam.k - 1.5) * 1.1, 9.5, 14); }

  /** Type scales evenly, so each name is measured once, large, and never again. Callers set the font to MEASURE px first. */
  private width(c: CanvasRenderingContext2D, size: number, text: string) {
    let w = this.widths.get(text);
    if (w === undefined) {
      const m = c.measureText(text), t = this.tall;
      w = m.width / MEASURE; this.widths.set(text, w);
      t.up = Math.max(t.up, m.actualBoundingBoxAscent / MEASURE); t.down = Math.max(t.down, m.actualBoundingBoxDescent / MEASURE);
    }
    return w * size;
  }
  private plate(l: LabelOut, p: P): Plate {
    const size = this.labelSize();
    return plateOf(l, p[0], p[1], Math.max(...l.lines.map((t) => this.widths.get(t) ?? 3)) * size, this.tall.up * size, this.tall.down * size);
  }

  /** Finds every name its place. Runs when the camera comes to rest, or when what is shown changes. */
  private layoutLabels() {
    const { s, cam } = this, size = Math.round(this.labelSize() * 2) / 2;
    const key = [cam.k.toFixed(2), cam.yaw.toFixed(2), cam.pitch.toFixed(2), s.view, s.origin, s.date, s.showFuture, s.lang].join();
    if (key === this.labelKey) return;
    // While the map moves, names hold on to their dots. They only make way for one another.
    if (this.labelKey && this.rough) { this.tuck(); return; }
    this.labelKey = key; this.tucked.clear();
    const c = this.base; c.font = `600 ${MEASURE}px ${this.font}`; c.textBaseline = "middle";
    if (this.widths.size > 4000 || !this.labelView.endsWith(` ${s.lang}`)) { this.widths.clear(); this.tall = { up: 0, down: 0 }; }
    const settled = this.labelView === `${s.view} ${s.lang}` ? this.labels : null;
    this.labelView = `${s.view} ${s.lang}`;
    const on = s.route && new Set(s.route.stations), items: LabelIn[] = [], dots: Dot[] = [];
    const [ox, oy] = this.project(0, 0, 0);
    this.rank.clear();
    this.n.stations.forEach((st, i) => {
      if (!this.shown(st.id)) return;
      const p = this.project(this.cur.stations[i * 3], this.cur.stations[i * 3 + 1], this.cur.stations[i * 3 + 2]), x = p[0] - ox, y = p[1] - oy;
      const radius = this.dot(st.id) + (st.id === s.selected ? 6 : 0);
      dots.push({ x, y, r: radius });
      if ((on && !on.has(st.id)) || (s.focusLine && !st.stops.some((q) => q.line === s.focusLine))) return;
      const stops = openStops(st, s.date), lines = new Set(stops.map((q) => q.line)).size, lrt = stops.length > 0 && stops.every((q) => this.n.line.get(q.line)!.mode === "lrt");
      const ends = (this.n.touching.get(st.id) ?? []).filter((e) => e.trackFrom <= s.date).length === 1;
      const sel = st.id === s.selected || !!s.marks?.get(st.id)?.label;
      if (lrt && cam.k < 3 && !sel && !on) return;
      if (s.hideNames && !s.marks?.has(st.id)) return;
      if (cam.k < 1.25 && !sel && !on && !s.focusLine && lines < 2 && !ends) return;
      const text = this.text(st.id), cut = split(text), priority = sel ? 10 : on ? 7 : lrt ? 1 : lines > 1 ? 6 : ends || s.marks?.has(st.id) ? 5 : 3;
      this.rank.set(st.id, priority);
      items.push({
        id: st.id, x, y, text, width: this.width(c, size, text), split: cut, splitWidth: cut && Math.max(...cut.map((q) => this.width(c, size, q))),
        radius, force: sel || !!on, priority, side: s.view === "loop" ? (this.cur.stations[i * 3] >= -1 ? 1 : -1) : 1, last: settled?.get(st.id)?.slot,
      });
    });
    const you = s.you && this.youAt();
    if (you) dots.push({ x: you[0] - ox, y: you[1] - oy, r: 9 });
    const rails: number[] = [], lw = this.lineWidth();
    this.n.edges.forEach((e, i) => {
      if (e.trackFrom > s.date && !s.showFuture) return;
      const half = (this.n.line.get(e.line)!.mode === "lrt" ? lw * 0.62 : lw) / 2;
      let lx = NaN, ly = NaN;
      for (let q = 0; q < N; q++) {
        const j = (i * N + q) * 3, p = this.project(this.cur.edges[j], this.cur.edges[j + 1], this.cur.edges[j + 2]), x = p[0] - ox, y = p[1] - oy;
        if (q) rails.push(lx, ly, x, y, half);
        lx = x; ly = y;
      }
    });
    // Panels lying on the map, and the minute notes on the rings.
    const home = this.el.getBoundingClientRect(), blocks: Box[] = s.view === "minutes" ? this.ringNotes().map((m): Box => { const y = m * UNITS_PER_MINUTE * cam.k; return [-24, y - 9, 24, y + 9]; }) : [];
    const lids: Box[] = [];
    for (const o of this.el.parentElement?.querySelectorAll(".caption, .over .seg") ?? []) {
      const r = o.getBoundingClientRect(), b: Box = [r.left - home.left - ox - 4, r.top - home.top - oy - 2, r.right - home.left - ox + 4, r.bottom - home.top - oy + 2];
      if (r.width) { blocks.push(b); if (o.classList.contains("seg")) lids.push(b); }
    }
    const open = items.filter((q) => q.force || !lids.some((b) => q.x > b[0] && q.x < b[2] && q.y > b[1] && q.y < b[3]));
    const up = this.tall.up * size, down = this.tall.down * size, { pad } = this;
    this.labels = placeLabels({
      items: open, dots, rails: Float32Array.from(rails), up, down, row: Math.max(size * 1.1, up + down + 1), blocks, leads: cam.k >= 5 ? 0 : cam.k >= 3 ? 5 : undefined, close: s.view === "island" || s.view === "depth" ? clamp((cam.k - 5.6) / 2.4, 0, 1) : clamp((cam.k - 3) / 2, 0, 1),
      view: [pad.left + 2 - ox, 2 - oy, this.w - 4 - ox, this.h - (pad.left ? 2 : pad.bottom - 50) - oy],
    });
    // Halos match the ground. A name out at sea gets one in the sea's colour.
    const ground = new Path2D();
    this.poly(ground as unknown as CanvasRenderingContext2D, this.cur.land);
    if (this.mood.geo > 0.5) for (const r of this.l.others) { const ring = new Path2D(); this.poly(ring as unknown as CanvasRenderingContext2D, r); ground.addPath(ring); }
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    for (const [id, l] of this.labels) {
      const p = this.locate(id)!;
      if (p[0] < 0 || p[0] > this.w || p[1] < 0 || p[1] > this.h) continue;
      const a = this.plate(l, p);
      l.wet = [-1, -0.5, 0, 0.5, 1].every((t) => !c.isPointInPath(ground, a.x + a.w * t * a.cos, a.y + a.w * t * a.sin));
    }
    c.restore();
  }

  /** Zooming out draws dots together faster than names can be placed again, so the lesser of two that meet waits. */
  private tuck() {
    this.tucked.clear();
    const seen = [...this.labels].map(([id, l]) => ({ id, l, p: this.locate(id)! })).filter(({ p }) => p[0] > -160 && p[0] < this.w + 160 && p[1] > -100 && p[1] < this.h + 100)
      .sort((a, b) => (this.rank.get(b.id) ?? 0) - (this.rank.get(a.id) ?? 0));
    const dots = this.n.stations.filter((q) => this.shown(q.id)).map((q) => ({ id: q.id, p: this.locate(q.id)!, r: this.dot(q.id) })), kept: Plate[] = [];
    for (const { id, l, p } of seen) {
      const a = this.plate(l, p), firm = (this.rank.get(id) ?? 0) >= 7;
      if (!firm && (kept.some((b) => platesTouch(a, b, 2, 1)) || dots.some((d) => d.id !== id && plateToPoint(a, d.p[0], d.p[1]) < d.r))) this.tucked.add(id); else kept.push(a);
    }
  }

  private drawLabels(c: CanvasRenderingContext2D) {
    // The last stretch of a morph is all but still: place names then, and check them once more at rest.
    if (this.morph < 1 && this.morph > 0.86 && !this.early) { this.early = true; this.labelKey = ""; }
    if (this.morph >= 0.86) this.layoutLabels();
    const size = Math.round(this.labelSize() * 2) / 2, { pal } = this;
    c.font = `600 ${size}px ${this.font}`; c.textBaseline = "middle"; c.lineJoin = "round"; c.globalAlpha = this.labelAlpha;
    const seen: [string, LabelOut, P][] = [];
    for (const [id, l] of this.labels) {
      const p = this.locate(id)!;
      if (!this.tucked.has(id) && p[0] > -160 && p[0] < this.w + 160 && p[1] > -100 && p[1] < this.h + 100) seen.push([id, l, p]);
    }
    const leads = seen.filter(([, l]) => l.lead);
    if (leads.length) {
      c.beginPath();
      for (const [, l, p] of leads) { const [a, b, d, e] = l.lead!; c.moveTo(p[0] + a, p[1] + b); c.lineTo(p[0] + d, p[1] + e); }
      c.strokeStyle = pal.land; c.lineWidth = 3.6; c.stroke(); c.strokeStyle = pal.ink; c.lineWidth = 1.2; c.stroke();
    }
    c.lineWidth = 4;
    for (const [id, l, p] of seen) {
      c.save();
      c.translate(p[0] + l.dx, p[1] + l.dy); if (l.angle) c.rotate((l.angle * Math.PI) / 180); c.textAlign = l.align;
      c.fillStyle = id === this.s.selected ? pal.mark : pal.ink; c.strokeStyle = l.wet ? pal.sea : pal.land;
      const rows = l.lines.length === 2 ? [-l.row / 2, l.row / 2] : [0];
      rows.forEach((y, i) => c.strokeText(l.lines[i], 0, y)); rows.forEach((y, i) => c.fillText(l.lines[i], 0, y));
      c.restore();
    }
  }

  private drawTop(now: number) {
    const c = this.top, { s, pal } = this;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.clearRect(0, 0, this.w, this.h);
    if (s.rain.length && this.mood.geo > 0.1) this.drawRain(c, now);
    if (s.trains) {
      this.trains = trainsAt(this.n, this.runs, cityTime(new Date(), this.tz));
      // Zoomed right out, outlined trains would bury the lines, so they shrink to plain white dashes.
      const small = this.cam.k < 1.4, wide = small ? this.lineWidth() * 0.6 : this.lineWidth() * 0.86 + 1, len = wide * (small ? 2.6 : 2.1);
      const here = new Set<string>();
      c.lineWidth = 1; c.strokeStyle = pal.dark ? pal.sea : pal.ink; c.fillStyle = "#ffffff";
      for (const t of this.trains) {
        if (s.route && !s.route.edges.has(this.n.edges[t.edge].key)) continue;
        if (s.focusLine && s.focusLine !== t.line) continue;
        const [p, a] = this.onEdge(t.edge, t.t);
        if (t.dwell) { here.add(t.id); if (!this.dwelling.has(t.id) && this.on.arrive) this.on.arrive(t, clamp((p[0] / this.w) * 2 - 1, -1, 1)); }
        if (p[0] < -10 || p[1] < -10 || p[0] > this.w + 10 || p[1] > this.h + 10) continue;
        c.save(); c.globalAlpha = t.alpha; c.translate(p[0], p[1]); c.rotate(a);
        c.beginPath(); c.roundRect(-len / 2, -wide / 2, len, wide, wide / 2); c.fill(); if (!small) c.stroke(); c.restore();
      }
      this.dwelling = here;
    }
    if (s.you) { const u = this.youAt(); if (u) { c.fillStyle = pal.mark; c.strokeStyle = "#fff"; c.lineWidth = 2.5; c.beginPath(); c.arc(u[0], u[1], 7, 0, 7); c.fill(); c.stroke(); } }
    for (const id of new Set([this.hovered, s.selected])) {
      if (!id) continue;
      const p = this.locate(id); if (!p) continue;
      const r = this.dot(id) + 4 + (id === s.selected && !this.reduced ? Math.sin(now / 420) * 1.2 : 0);
      c.strokeStyle = pal.mark; c.lineWidth = id === s.selected ? 3 : 2; c.beginPath(); c.arc(p[0], p[1], r, 0, 7); c.stroke();
    }
  }
  private youAt(): P | null { const u = this.s.you!; if (this.mood.geo < 0.95) return null; const g = this.l.toGeo([u.lng, u.lat]); return this.project(g[0], g[1], 0); }

  private onEdge(i: number, t: number): [P, number] {
    const f = t * (N - 1), k = Math.min(N - 2, Math.floor(f)), u = f - k, a = this.cur.edges, j = (i * N + k) * 3;
    const p = this.project(a[j], a[j + 1], a[j + 2]), q = this.project(a[j + 3], a[j + 4], a[j + 5]);
    return [[p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u], Math.atan2(q[1] - p[1], q[0] - p[0])];
  }

  private drawRain(c: CanvasRenderingContext2D, now: number) {
    c.strokeStyle = this.pal.dark ? "#8fc3ff" : "#1f5fa8"; c.lineCap = "round";
    const t = this.reduced ? 0 : now / 700;
    for (const g of this.s.rain) {
      const [gx, gy] = this.l.toGeo([g.lng, g.lat]), reach = 15, count = clamp(Math.round(8 + g.mm * 7), 8, 60);
      c.globalAlpha = clamp(0.45 + g.mm * 0.12, 0.45, 0.95) * this.mood.geo; c.lineWidth = clamp(1 + g.mm * 0.25, 1, 2.4);
      c.beginPath();
      for (let i = 0; i < count; i++) {
        const a = i * 2.399, r = Math.sqrt((i + 0.5) / count) * reach, fall = (t + i * 0.37) % 1;
        const p = this.project(gx + Math.cos(a) * r, gy + Math.sin(a) * r, 0), l = 5 + this.cam.k * 1.2;
        const y = p[1] - 8 + fall * 12, x = p[0] + 3 - fall * 4;
        c.moveTo(x, y); c.lineTo(x - l * 0.3, y + l);
      }
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  get trainCount() { return this.trains.length; }
}
