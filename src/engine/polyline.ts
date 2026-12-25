export type P = [number, number];
/** Points per edge. Every layout samples an edge the same number of times so shapes can morph into each other. */
export const N = 14;

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const polar = (deg: number, r: number): P => {
  const a = (deg * Math.PI) / 180;
  return [r * Math.sin(a), -r * Math.cos(a)];
};
export const angleOf = ([x, y]: P) => ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;

export function resample(pts: P[], n = N): P[] {
  if (pts.length < 2) return Array.from({ length: n }, () => [...pts[0]] as P);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[cum.length - 1] || 1;
  const out: P[] = [];
  for (let k = 0, i = 1; k < n; k++) {
    const d = (total * k) / (n - 1);
    while (i < pts.length - 1 && cum[i] < d) i++;
    const seg = cum[i] - cum[i - 1] || 1, t = Math.min(1, Math.max(0, (d - cum[i - 1]) / seg));
    out.push([lerp(pts[i - 1][0], pts[i][0], t), lerp(pts[i - 1][1], pts[i][1], t)]);
  }
  return out;
}

/** Arc about the origin, taking the short way round. */
export function arc(a: P, b: P, steps = 24): P[] {
  const ra = Math.hypot(...a), rb = Math.hypot(...b);
  const from = angleOf(a);
  let d = angleOf(b) - from;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return Array.from({ length: steps + 1 }, (_, i) => polar(from + (d * i) / steps, lerp(ra, rb, i / steps)));
}

/** Rounds the corner at b between a and c. */
export function fillet(a: P, b: P, c: P, r: number, steps = 8): P[] {
  const la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const d = Math.min(r, la * 0.98, lc * 0.98);
  if (d < 0.01) return [b];
  const p: P = [b[0] + ((a[0] - b[0]) * d) / la, b[1] + ((a[1] - b[1]) * d) / la];
  const q: P = [b[0] + ((c[0] - b[0]) * d) / lc, b[1] + ((c[1] - b[1]) * d) / lc];
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, u = 1 - t;
    return [u * u * p[0] + 2 * u * t * b[0] + t * t * q[0], u * u * p[1] + 2 * u * t * b[1] + t * t * q[1]] as P;
  });
}
