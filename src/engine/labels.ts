/** Places as many names as fit without touching each other, preferring spots that keep clear of the tracks. */
export type LabelIn = { id: string; x: number; y: number; text: string; width: number; priority: number; radius: number; side: 1 | -1; force?: boolean; /** the name on two lines, and its width then */ split?: [string, string]; splitWidth?: number };
export type LabelOut = { id: string; dx: number; dy: number; angle: number; align: "left" | "right" | "center"; lines: string[] };

/** left, top, right, bottom of what the reader can see */
export type Box = [number, number, number, number];
const CELL = 24;
class Grid {
  private m = new Map<number, number[]>();
  key(x: number, y: number) { return (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(y / CELL) + 4096; }
  add(x: number, y: number, r: number, tag: number) { const k = this.key(x, y); const a = this.m.get(k); a ? a.push(x, y, r, tag) : this.m.set(k, [x, y, r, tag]); }
  hits(x: number, y: number, r: number, skip = -1) {
    let c = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const a = this.m.get(this.key(x + i * CELL, y + j * CELL));
      if (a) for (let q = 0; q < a.length; q += 4) if (a[q + 3] !== skip && Math.hypot(a[q] - x, a[q + 1] - y) < a[q + 2] + r) c++;
    }
    return c;
  }
}

export function placeLabels(items: LabelIn[], track: Float32Array, size: number, blocks: [number, number, number][] = [], tries = 1, view?: Box): Map<string, LabelOut> {
  const rails = new Grid();
  for (let i = 0; i < track.length; i += 2) rails.add(track[i], track[i + 1], 1.5, -2);
  let best: { out: Map<string, LabelOut>; score: number } | null = null;
  for (let t = 0; t < tries; t++) {
    const got = pack(items, rails, size, blocks, t, view);
    if (!best || got.score > best.score) best = got;
    if (best.out.size === items.length) break;
  }
  return best!.out;
}

/** One greedy pass. Later passes shuffle names of equal importance, because the first to sit decides who fits. */
function pack(items: LabelIn[], rails: Grid, size: number, blocks: [number, number, number][], seed: number, view?: Box) {
  const solid = new Grid();
  items.forEach((it, i) => solid.add(it.x, it.y, it.radius + 1, i));
  for (const [x, y, q] of blocks) solid.add(x, y, q, -3);
  const out = new Map<string, LabelOut>();
  let score = 0;
  const shuffle = (i: number) => (seed ? Math.imul((i + 1) * 2654435761, seed * 40503 + 7) >>> 8 : i);
  const r = size * 0.52;
  // Names close to the edge have the fewest places to go, so they choose first among near equals.
  const rank = items.map((it) => it.priority + (view && ((it.x < view[2] && view[2] - it.x < it.width + it.radius + 6) || (it.x > view[0] && it.x - view[0] < it.width + it.radius + 6)) ? 1.5 : 0));
  const order = items.map((_, i) => i).sort((a, b) => rank[b] - rank[a] || shuffle(a) - shuffle(b));
  for (const i of order) {
    const it = items[i], gap = it.radius + 5, s = it.side;
    const right = s === 1 ? "left" : "right", left = s === 1 ? "right" : "left";
    const g = gap, d = gap * 0.75, tall = size * 0.45;
    const options: [LabelOut["align"], number, number, number, boolean][] = [
      [right, s * g, 0, 0, false], [left, -s * g, 0, 0, false],
      [right, s * d, -d, -s * 45, false], [right, s * d, d, s * 45, false],
      [right, s * g, 0, 0, true], [left, -s * g, 0, 0, true],
      [left, -s * d, -d, s * 45, false], [left, -s * d, d, -s * 45, false],
      ["center", 0, -g - tall, 0, false], ["center", 0, g + tall, 0, false],
      ["center", 0, -g - size, 0, true], ["center", 0, g + size, 0, true],
      [right, s * d, -d - tall, 0, false], [right, s * d, d + tall, 0, false], [left, -s * d, -d - tall, 0, false], [left, -s * d, d + tall, 0, false],
    ];
    const inView = view && it.x > view[0] && it.x < view[2] && it.y > view[1] && it.y < view[3];
    let best: LabelOut | null = null, bestCost = Infinity, bestDots: number[] = [];
    options.forEach(([align, dx, dy, angle, two], place) => {
      if (two && !it.split) return;
      const width = two ? it.splitWidth! : it.width, rows = two ? [-size * 0.55, size * 0.55] : [0];
      const a = (angle * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
      const from = align === "left" ? 0 : align === "right" ? -width : -width / 2;
      const dots: number[] = [];
      let blocked = 0, over = 0, cut = 0;
      const steps = Math.max(1, Math.ceil(width / (size * 0.9)));
      for (const row of rows) for (let k = 0; k <= steps; k++) {
        const q = from + Math.min(width - r, Math.max(r, (width * k) / steps));
        const x = it.x + dx + q * cos - row * sin, y = it.y + dy + q * sin + row * cos;
        dots.push(x, y);
        blocked += solid.hits(x, y, r, i);
        if (blocked && !it.force) return;
        if (inView && (x - r < view[0] || x + r > view[2] || y - r < view[1] || y + r > view[3])) cut++;
        over += rails.hits(x, y, r * 0.8);
      }
      const cost = place * 0.9 + over * 0.9 + blocked * 6 + cut * 14;
      if (cost < bestCost) { bestCost = cost; best = { id: it.id, dx, dy, angle, align, lines: two ? it.split! : [it.text] }; bestDots = dots; }
    });
    if (!best) continue;
    // A name that would sit right on top of the tracks is worse than no name, unless it matters.
    if (bestCost > 26 && it.priority < 5 && !it.force) continue;
    out.set(it.id, best);
    score += 16 + it.priority * 6 - bestCost * 1.5;
    for (let k = 0; k < bestDots.length; k += 2) solid.add(bestDots[k], bestDots[k + 1], r, 1e6 + i);
  }
  return { out, score };
}
