/**
 * Decides where station names go. Names are real rectangles here, as wide and tall as the type measures, so what
 * passes these checks is clear on screen too. A name never touches another name or a dot; it keeps off the tracks when it can,
 * reads level unless only a slant fits, and sits out when there is no decent spot for it at this scale.
 */
export type LabelIn = {
  id: string; x: number; y: number; text: string; width: number; priority: number; /** the dot as drawn */ radius: number; side: 1 | -1;
  /** show it whatever it costs */ force?: boolean;
  /** the name on two lines, and its width then */ split?: [string, string]; splitWidth?: number;
  /** where it sat last time, kept if nothing much better turned up */ last?: string;
};
export type LabelOut = {
  id: string; dx: number; dy: number; angle: number; align: "left" | "right" | "center"; lines: string[];
  /** distance between the two lines */ row: number; /** name of the spot, for `last` */ slot: string;
  /** a hairline from the dot to a name that stands off, relative to the station */ lead?: [number, number, number, number];
  /** lies wholly on the sea, so its halo takes the sea's colour */ wet?: boolean;
};
export type Dot = { x: number; y: number; r: number };
/** left, top, right, bottom */
export type Box = [number, number, number, number];
/** x1, y1, x2, y2, half the width of the ink, for every straight bit of track */
export const RAIL = 5;
export type Scene = {
  items: LabelIn[]; dots: Dot[]; rails: Float32Array;
  /** ink above and below the middle of a line, and between two lines */ up: number; down: number; row: number;
  /** panels and notes nothing may sit on */ blocks?: Box[];
  /** what the reader can see: a name stays inside with its dot, or outside with it */ view?: Box;
  /** names this important may stand off their dot on a hairline */ leads?: number;
  /** 0 to 1: close up there is room, so every name is worth some trouble */ close?: number;
};

/** A rectangle: centre, half width, half height, and which way it reads. */
export type Plate = { x: number; y: number; w: number; h: number; cos: number; sin: number };
type Spot = LabelOut & { plate: Plate; cost: number; /** bounds of name and hairline */ x0: number; y0: number; x1: number; y1: number };

const SLANT = -45, SC = Math.cos((SLANT * Math.PI) / 180), SS = Math.sin((SLANT * Math.PI) / 180);

const over = (a: number, b: number) => Math.abs(a) < b;
export function platesTouch(p: Plate, q: Plate, gx = 0, gy = 0): boolean {
  const dx = q.x - p.x, dy = q.y - p.y, pw = p.w + gx, ph = p.h + gy;
  const c = p.cos * q.cos + p.sin * q.sin, s = Math.abs(p.cos * q.sin - p.sin * q.cos), k = Math.abs(c);
  return over(dx * p.cos + dy * p.sin, pw + q.w * k + q.h * s) && over(dy * p.cos - dx * p.sin, ph + q.w * s + q.h * k)
    && over(dx * q.cos + dy * q.sin, q.w + pw * k + ph * s) && over(dy * q.cos - dx * q.sin, q.h + pw * s + ph * k);
}
/** From the edge of a rectangle to a point, 0 inside it. */
export function plateToPoint(p: Plate, x: number, y: number): number {
  const dx = x - p.x, dy = y - p.y, u = Math.max(0, Math.abs(dx * p.cos + dy * p.sin) - p.w), v = Math.max(0, Math.abs(dy * p.cos - dx * p.sin) - p.h);
  return Math.sqrt(u * u + v * v);
}
/** How much of a segment runs under a rectangle grown by g. */
export function underPlate(p: Plate, x1: number, y1: number, x2: number, y2: number, g = 0): number {
  const ax = (x1 - p.x) * p.cos + (y1 - p.y) * p.sin, ay = (y1 - p.y) * p.cos - (x1 - p.x) * p.sin;
  const bx = (x2 - p.x) * p.cos + (y2 - p.y) * p.sin, by = (y2 - p.y) * p.cos - (x2 - p.x) * p.sin;
  const w = p.w + g, h = p.h + g;
  if ((ax > w && bx > w) || (ax < -w && bx < -w) || (ay > h && by > h) || (ay < -h && by < -h)) return 0;
  const dx = bx - ax, dy = by - ay; let t0 = 0, t1 = 1;
  if (dx) { const a = (-w - ax) / dx, b = (w - ax) / dx; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
  if (dy) { const a = (-h - ay) / dy, b = (h - ay) / dy; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
  return t1 > t0 ? (t1 - t0) * Math.sqrt(dx * dx + dy * dy) : 0;
}
function pointToSegment(x: number, y: number, a: number, b: number, c: number, d: number) {
  const vx = c - a, vy = d - b, t = Math.max(0, Math.min(1, ((x - a) * vx + (y - b) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(a + vx * t - x, b + vy * t - y);
}
const turn = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
const cross = (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) =>
  turn(a, b, c, d, e, f) * turn(a, b, c, d, g, h) < 0 && turn(e, f, g, h, a, b) * turn(e, f, g, h, c, d) < 0;

/** What leaving a name out costs, which is also the most a name may cost before it is left out. `close` runs from 0 to 1. */
const worth = (it: LabelIn, close = 0) => (it.force ? 1e4 : (it.priority >= 6 ? 48 : it.priority >= 5 ? 32 : it.priority >= 3 ? 27 : 12) * (1 - close) + (it.priority >= 6 ? 130 : 110) * close);

const CELL = 64;
const cell = (x: number, y: number) => (Math.floor(x / CELL) + 32768) * 65536 + Math.floor(y / CELL) + 32768;
/** Which things are near a box. */
class Bins {
  private m = new Map<number, number[]>(); private seen: Uint32Array; private stamp = 0;
  constructor(count: number) { this.seen = new Uint32Array(count); }
  add(i: number, x0: number, y0: number, x1: number, y1: number) {
    for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) for (let y = Math.floor(y0 / CELL); y <= Math.floor(y1 / CELL); y++) {
      const k = (x + 32768) * 65536 + y + 32768, a = this.m.get(k); a ? a.push(i) : this.m.set(k, [i]);
    }
  }
  /** Long segments are walked, so a slanting one does not fill its whole bounding box. */
  line(i: number, a: number, b: number, c: number, d: number) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(c - a), Math.abs(d - b)) / (CELL / 2))); let was = -1;
    for (let q = 0; q <= n; q++) { const k = cell(a + ((c - a) * q) / n, b + ((d - b) * q) / n); if (k === was) continue; was = k; const l = this.m.get(k); l ? l[l.length - 1] !== i && l.push(i) : this.m.set(k, [i]); }
  }
  near(x0: number, y0: number, x1: number, y1: number): number[] {
    const out: number[] = [], s = ++this.stamp;
    for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) for (let y = Math.floor(y0 / CELL); y <= Math.floor(y1 / CELL); y++) {
      const a = this.m.get((x + 32768) * 65536 + y + 32768);
      if (a) for (const i of a) if (this.seen[i] !== s) { this.seen[i] = s; out.push(i); }
    }
    return out;
  }
}

const REACH = [13, 22, 34, 48];
const COMPASS = Array.from({ length: 16 }, (_, i) => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)]);

/** The spots worth considering for one name: the level ones beside its dot, or the fallbacks, a slant and (with `leads`) a hairline. */
function spotsFor(it: LabelIn, sc: Scene, dots: Dot[], rails: number[], far: boolean, leads: boolean): Spot[] {
  const { up, down, row } = sc, R = sc.rails, r = it.radius, s = it.side, limit = worth(it, sc.close), out: Spot[] = [];
  const V = sc.view, inside = !V || (it.x > V[0] && it.x < V[2] && it.y > V[1] && it.y < V[3]);
  const mid = (down - up) / 2, one = (up + down) / 2;

  const weigh = (slot: string, taste: number, align: LabelOut["align"], dx: number, dy: number, angle: number, two: boolean, lead?: [number, number, number, number]) => {
    const width = two ? it.splitWidth! : it.width, w = width / 2, h = two ? one + row / 2 : one, cos = angle ? SC : 1, sin = angle ? SS : 0;
    const u = align === "left" ? w : align === "right" ? -w : 0;
    const p: Plate = { x: it.x + dx + u * cos - mid * sin, y: it.y + dy + u * sin + mid * cos, w, h, cos, sin };
    let cost = taste - (it.last === slot ? 7 : 0);
    const ew = w * cos + h * -sin, eh = w * -sin + h * cos;
    // Whole, and on the page.
    if (V && (inside ? p.x - ew < V[0] || p.x + ew > V[2] || p.y - eh < V[1] || p.y + eh > V[3] : p.x + ew > V[0] - 12 && p.x - ew < V[2] + 6 && p.y + eh > V[1] - 4 && p.y - eh < V[3] + 4)) { if (!it.force) return; cost += 80; }
    for (const b of sc.blocks ?? []) if (p.x + ew > b[0] && p.x - ew < b[2] && p.y + eh > b[1] && p.y - eh < b[3]) { if (!it.force) return; cost += 60; }
    if (lead) for (const b of sc.blocks ?? []) if (underPlate({ x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, w: (b[2] - b[0]) / 2, h: (b[3] - b[1]) / 2, cos: 1, sin: 0 }, it.x + lead[0], it.y + lead[1], it.x + lead[2], it.y + lead[3])) cost += 15;
    const x0 = Math.min(p.x - ew, lead ? it.x + lead[2] : Infinity, lead ? it.x : Infinity), x1 = Math.max(p.x + ew, lead ? it.x + lead[2] : -Infinity, lead ? it.x : -Infinity);
    const y0 = Math.min(p.y - eh, lead ? it.y + lead[3] : Infinity, lead ? it.y : Infinity), y1 = Math.max(p.y + eh, lead ? it.y + lead[3] : -Infinity, lead ? it.y : -Infinity);
    // Clear of every other dot, and nearer to its own than to any other.
    const own = lead ? 0 : Math.max(0, plateToPoint(p, it.x, it.y) - r);
    for (const d of dots) {
      const f = d.r + 16;
      if (d.x < x0 - f || d.x > x1 + f || d.y < y0 - f || d.y > y1 + f || (d.x === it.x && d.y === it.y)) continue;
      const m = plateToPoint(p, d.x, d.y) - d.r;
      if (m < 1.5) { if (!it.force) return; cost += 200; continue; }
      if (lead) { if (m < 6) cost += (6 - m) * 1.1; if (pointToSegment(d.x, d.y, it.x + lead[0], it.y + lead[1], it.x + lead[2], it.y + lead[3]) < d.r + 2) { if (!it.force) return; cost += 60; } }
      else if (m < own + 3) cost += 6 + (own + 3 - m) * 2; else if (m < 13) cost += (13 - m) * 0.6;
      // A dot in line with a name, or straight above or below its middle, looks like its owner.
      if (m < 16) { if (Math.abs((d.y - p.y) * cos - (d.x - p.x) * sin) < h + d.r * 0.4) cost += 6; else if (Math.abs((d.x - p.x) * cos + (d.y - p.y) * sin) < w * 0.8) cost += 2.5; }
      if (cost > limit) return;
    }
    for (const i of rails) {
      const a = R[i], b = R[i + 1], e = R[i + 2], f = R[i + 3], g = R[i + 4] + 1;
      if ((a < x0 - g && e < x0 - g) || (a > x1 + g && e > x1 + g) || (b < y0 - g && f < y0 - g) || (b > y1 + g && f > y1 + g)) continue;
      const len = underPlate(p, a, b, e, f, g);
      if (len) cost += len * 0.34;
      else if (!lead) continue;
      if (lead && cross(it.x + lead[0], it.y + lead[1], it.x + lead[2], it.y + lead[3], a, b, e, f)) cost += 2.5;
      if (cost > limit) return;
    }
    if (cost > limit) return;
    out.push({ id: it.id, dx, dy, angle, align, lines: two ? it.split! : [it.text], row, slot, lead, plate: p, cost, x0, y0, x1, y1 });
  };

  const E = s === 1 ? "left" : "right", W = s === 1 ? "right" : "left", g = r + 3.5, d = r * 0.72 + 2.5;
  if (!far) for (const two of it.split ? [false, true] : [false]) {
    const q = two ? "2" : "", t = two ? 2.6 : 0, half = two ? row / 2 : 0, T = d + down + half, B = d + up + half, top = g + down + half, bottom = g + up + half, w = (two ? it.splitWidth! : it.width) / 2;
    weigh("e" + q, t, E, s * g, 0, 0, two); weigh("w" + q, t + 1, W, -s * g, 0, 0, two);
    weigh("ne" + q, t + 1.6, E, s * d, -T, 0, two); weigh("se" + q, t + 1.6, E, s * d, B, 0, two);
    weigh("nw" + q, t + 2.6, W, -s * d, -T, 0, two); weigh("sw" + q, t + 2.6, W, -s * d, B, 0, two);
    weigh("n" + q, t + 2, "center", 0, -top, 0, two); weigh("s" + q, t + 2, "center", 0, bottom, 0, two);
    if (w > r * 1.6) for (const v of [-1, 1]) { weigh(`n${v}` + q, t + 3.2, "center", v * w * 0.55, -top, 0, two); weigh(`s${v}` + q, t + 3.2, "center", v * w * 0.55, bottom, 0, two); }
  }
  // One slant only, rising to the right, so slanted names all read the same way.
  if (far) { weigh("up", 18, "left", d + 1, -d - 1, SLANT, false); weigh("down", 19, "right", -d - 1, d + 1, SLANT, false); }
  if (leads) for (const reach of REACH) for (let k = 0; k < 16; k++) {
    const [cx, cy] = COMPASS[k], ex = cx * (r + reach), ey = cy * (r + reach), align = cx > 0.3 ? "left" : cx < -0.3 ? "right" : "center";
    for (const two of it.split ? [false, true] : [false]) {
      const half = two ? row / 2 : 0, rise = align === "center" ? (cy > 0 ? up + half : -down - half) : cy > 0.5 ? up * 0.5 + half * 0.6 : cy < -0.5 ? -down * 0.5 - half * 0.6 : 0;
      weigh(`${k}.${reach}${two ? "t" : ""}`, 8.5 + reach * 0.24 + (two ? 1.5 : 0), align, ex + (align === "left" ? 3 : align === "right" ? -3 : 0), ey + rise + (align === "center" ? (cy > 0 ? 3 : -3) : 0), 0, two, [cx * r, cy * r, ex, ey]);
    }
  }
  return out.sort((a, b) => a.cost - b.cost);
}

function clash(a: Spot, ax: number, ay: number, b: Spot, bx: number, by: number): boolean {
  const m0 = a.row * 0.5;
  if (a.x0 - m0 > b.x1 || b.x0 - m0 > a.x1 || a.y0 - m0 > b.y1 || b.y0 - m0 > a.y1) return false;
  // Two names one line apart read as one name, so keep a good part of a line between them.
  if (platesTouch(a.plate, b.plate, a.row * 0.5, a.row * 0.38)) return true;
  const l = a.lead, m = b.lead;
  if (l && underPlate(b.plate, ax + l[0], ay + l[1], ax + l[2], ay + l[3], 2)) return true;
  if (m && underPlate(a.plate, bx + m[0], by + m[1], bx + m[2], by + m[3], 2)) return true;
  return !!(l && m && cross(ax + l[0], ay + l[1], ax + l[2], ay + l[3], bx + m[0], by + m[1], bx + m[2], by + m[3]));
}

export function placeLabels(sc: Scene): Map<string, LabelOut> {
  const { items, dots, rails } = sc, n = items.length;
  const railBins = new Bins(rails.length / RAIL), dotBins = new Bins(dots.length);
  for (let i = 0; i < rails.length; i += RAIL) railBins.line(i / RAIL, rails[i], rails[i + 1], rails[i + 2], rails[i + 3]);
  dots.forEach((d, i) => dotBins.add(i, d.x - d.r, d.y - d.r, d.x + d.r, d.y + d.r));

  const spots: Spot[][] = [], wide = new Uint8Array(n), c = sc.view;
  const leads = items.map((it) => (it.force || it.priority >= (sc.leads ?? Infinity)) && !(c && (it.x < c[0] - 60 || it.x > c[2] + 60 || it.y < c[1] - 60 || it.y > c[3] + 60)));
  const look = (i: number, far: boolean) => {
    const it = items[i], room = far ? (leads[i] ? REACH[3] : 0) : 0, rx = Math.max(it.radius + 8 + it.width + room, 40), ry = it.radius + 12 + Math.max(far ? it.width * 0.75 : 0, sc.row * 2 + room);
    const x0 = it.x - rx, x1 = it.x + rx, y0 = it.y - ry, y1 = it.y + ry, seg: number[] = [], by: Dot[] = [];
    for (const k of railBins.near(x0, y0, x1, y1)) {
      const q = k * RAIL, a = rails[q], b = rails[q + 1], d = rails[q + 2], e = rails[q + 3];
      if ((a > x0 || d > x0) && (a < x1 || d < x1) && (b > y0 || e > y0) && (b < y1 || e < y1)) seg.push(q);
    }
    for (const k of dotBins.near(x0 - 16, y0 - 16, x1 + 16, y1 + 16)) by.push(dots[k]);
    return spotsFor(it, sc, by, seg, far, far && leads[i]);
  };
  /** The fallbacks are many, so they are weighed only for names that need them. */
  const widen = (i: number) => {
    if (wide[i]) return;
    wide[i] = 1; spots[i] = [...spots[i], ...look(i, true)].sort((a, b) => a.cost - b.cost);
  };
  for (let i = 0; i < n; i++) spots.push(look(i, false));
  for (let i = 0; i < n; i++) if (!(spots[i][0]?.cost < 9)) widen(i);

  // Only names this close can ever touch.
  const reach = items.map((it, i) => it.width + it.radius + (leads[i] ? REACH[3] : 0) + 12), near: number[][] = items.map(() => []);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const m = reach[i] + reach[j], v = Math.max(leads[i] ? 100 : items[i].width * 0.8 + 45, 45) + Math.max(leads[j] ? 100 : items[j].width * 0.8 + 45, 45);
    if (Math.abs(items[i].x - items[j].x) < m && Math.abs(items[i].y - items[j].y) < Math.min(m, v)) { near[i].push(j); near[j].push(i); }
  }

  const at: (Spot | null)[] = items.map(() => null);
  const hits = (i: number, a: Spot, j: number, b: Spot) => clash(a, items[i].x, items[i].y, b, items[j].x, items[j].y);
  const value = items.map((it) => worth(it, sc.close)), pays = (i: number) => (at[i] ? at[i]!.cost : value[i]);
  const order = items.map((_, i) => i).sort((a, b) => value[b] - value[a] || items[b].priority - items[a].priority || spots[a].length - spots[b].length || (items[a].id < items[b].id ? -1 : 1));

  const free = (i: number, s: Spot) => { for (const j of near[i]) if (at[j] && hits(i, s, j, at[j]!)) return false; return true; };
  for (const i of order) {
    at[i] = spots[i].find((s) => free(i, s)) ?? null;
    if (!at[i] && !wide[i]) { widen(i); at[i] = spots[i].find((s) => free(i, s)) ?? null; }
  }

  /** Give one name a better spot, moving up to three neighbours out of its way if that is better overall. */
  const improve = (i: number): boolean => {
    const now = pays(i), was = at[i];
    for (const s of spots[i]) {
      if (s.cost >= now - 0.4) return false;
      const block: number[] = [];
      for (const j of near[i]) if (at[j] && hits(i, s, j, at[j]!) && block.push(j) > 3) break;
      if (block.length > 3) continue;
      const kept = block.map((j) => at[j]);
      let bill = s.cost - now;
      at[i] = s; block.forEach((j) => { at[j] = null; });
      for (let q = 0; q < block.length && bill < 0; q++) {
        const j = block[q], alt = spots[j].find((t) => free(j, t)) ?? null;
        at[j] = alt; bill += (alt ? alt.cost : value[j]) - kept[q]!.cost;
      }
      if (bill < -0.4) return true;
      at[i] = was; block.forEach((j, q) => { at[j] = kept[q]; });
    }
    return false;
  };
  for (let round = 0; round < 3; round++) {
    let better = false;
    for (const i of order) if (improve(i)) better = true;
    if (!better) break;
  }

  // A name that must show and has nowhere clear takes the spot that covers least of the others that must, and the rest step back.
  for (const i of order) if (items[i].force && !at[i] && spots[i][0]) {
    const covers = (s: Spot) => near[i].filter((j) => at[j] && items[j].force && hits(i, s, j, at[j]!)).length;
    at[i] = spots[i].reduce((a, b) => (b.cost + covers(b) * 400 < a.cost + covers(a) * 400 ? b : a));
    for (const j of near[i]) if (at[j] && !items[j].force && hits(i, at[i]!, j, at[j]!)) at[j] = null;
  }
  const out = new Map<string, LabelOut>();
  at.forEach((s, i) => { if (s) { const { id, dx, dy, angle, align, lines, row, slot, lead } = s; out.set(id, { id, dx, dy, angle, align, lines, row, slot, lead }); } });
  return out;
}

/** The rectangle a placed name fills, for a station at x, y. */
export function plateOf(l: LabelOut, x: number, y: number, width: number, up: number, down: number): Plate {
  const cos = l.angle ? SC : 1, sin = l.angle ? SS : 0, w = width / 2, u = l.align === "left" ? w : l.align === "right" ? -w : 0, mid = (down - up) / 2;
  return { x: x + l.dx + u * cos - mid * sin, y: y + l.dy + u * sin + mid * cos, w, h: (up + down) / 2 + (l.lines.length === 2 ? l.row / 2 : 0), cos, sin };
}
