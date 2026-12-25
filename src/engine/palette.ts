import type { Sky } from "@/lib/clock";

export type Palette = {
  sea: string; land: string; ink: string; ink2: string; rule: string; wash: string; mark: string; onMark: string;
  green: string; water: string; dark: boolean;
};
const day: Palette = {
  sea: "#78c9c4", land: "#fbfdfb", ink: "#12263f", ink2: "#47596c", rule: "#d5dfe2", wash: "#e9f4f3", mark: "#d3225a", onMark: "#ffffff",
  green: "#dcefdc", water: "#bfe4e1", dark: false,
};
export const palettes: Record<Sky, Palette> = {
  day,
  dusk: { ...day, sea: "#f2a48b", water: "#fbd6c8" },
  night: {
    sea: "#10233f", land: "#1b3355", ink: "#eef5f6", ink2: "#a9bccb", rule: "#2d4566", wash: "#213a5c", mark: "#ff6d94", onMark: "#2a0713",
    green: "#1d3f55", water: "#142b4b", dark: true,
  },
};

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export function mix(a: string, b: string, t: number) {
  const x = rgb(a), y = rgb(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}
const lum = (h: string) => {
  const [r, g, b] = rgb(h).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** Line inks are printed darker or lighter only as far as the ground demands. */
export function inkOn(color: string, ground: string, min = 3) {
  const toward = lum(ground) > 0.4 ? "#000000" : "#ffffff";
  let c = color;
  for (let i = 1; i <= 30 && contrast(c, ground) < min; i++) c = mix(color, toward, i * 0.02);
  return c;
}
const INK = "#12263f";
/**
 * A line's colour as a ground for small type. Inks that signs print white on keep white, printed a shade
 * deeper where that is what it takes to reach 4.5:1; pale ones take dark type.
 */
export function plate(color: string): { background: string; color: string } {
  if (contrast(color, "#ffffff") < 3.6) return { background: color, color: INK };
  return { background: inkOn(color, "#ffffff", 4.5), color: "#ffffff" };
}
export const textOn = (bg: string) => (contrast(bg, "#ffffff") >= 3.6 ? "#ffffff" : INK);
