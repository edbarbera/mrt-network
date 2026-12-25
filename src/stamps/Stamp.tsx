import { PALETTES, hash, stampArt } from "./assign";
import { Motif, motif, type Corner, type Inks } from "./motifs";

export type StampStation = { id: string; name: string; codes: { code: string; color: string }[] };
export type StampProps = {
  station: StampStation;
  /** mint = not visited, muted inks. cancelled = visited, full inks and a postmark. */
  state: "mint" | "cancelled";
  /** ISO date, or any short text */
  date?: string;
  /** width in px */
  size?: number;
  caption?: boolean;
  country?: string;
};

// ---- ink -----------------------------------------------------------------------------------------------------------
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const light = (hex: string) => { const [r, g, b] = rgb(hex).map((v) => (v / 255) ** 2.2); return 0.213 * r! + 0.715 * g! + 0.072 * b!; };
/** a first, pale pull of the same ink: most of the colour out, some paper in */
const mute = (hex: string) => {
  const c = rgb(hex), grey = 0.3 * c[0]! + 0.59 * c[1]! + 0.11 * c[2]!, paper = [240, 243, 241];
  return "#" + c.map((v, i) => Math.round((v * 0.3 + grey * 0.7) * 0.6 + paper[i]! * 0.4).toString(16).padStart(2, "0")).join("");
};
const pale = new Map<string, Inks>();
const inksFor = (id: keyof typeof PALETTES, muted: boolean): Inks => {
  if (!muted) return PALETTES[id];
  let m = pale.get(id);
  if (!m) pale.set(id, (m = Object.fromEntries(Object.entries(PALETTES[id]).map(([k, v]) => [k, mute(v)])) as Inks));
  return m;
};

// ---- paper ---------------------------------------------------------------------------------------------------------
const WIDE = 120, FX = 10, FY = 11.25, PITCH = 7.5, HOLE = 2.25;
/** Comb perforation: holes sit on a grid shared with the neighbouring stamps, so corners are quarter bites. */
const perforated = (w: number, h: number) => {
  const side = (count: number, dx: number, dy: number) => {
    let d = "";
    for (let i = 1; i < count; i++) d += `l${dx * (PITCH - 2 * HOLE)} ${dy * (PITCH - 2 * HOLE)}a${HOLE} ${HOLE} 0 0 0 ${dx * 2 * HOLE} ${dy * 2 * HOLE}`;
    return `${d}l${dx * (PITCH - 2 * HOLE)} ${dy * (PITCH - 2 * HOLE)}`;
  };
  const corner = (x: number, y: number) => `a${HOLE} ${HOLE} 0 0 0 ${x * HOLE} ${y * HOLE}`;
  return `M${HOLE} 0${side(w / PITCH, 1, 0)}${corner(1, 1)}${side(h / PITCH, 0, 1)}${corner(-1, 1)}${side(w / PITCH, -1, 0)}${corner(-1, -1)}${side(h / PITCH, 0, -1)}${corner(1, -1)}Z`;
};
const TALL = 157.5, SHORT = 142.5;
const PAPER = { [TALL]: perforated(WIDE, TALL), [SHORT]: perforated(WIDE, SHORT) };

// ---- lettering -----------------------------------------------------------------------------------------------------
/** Width in ems at wdth 88. Text is then set to exactly this length, so any fallback face still fits. */
const ems = (s: string) => {
  let w = 0;
  for (const c of s) w += /[MW]/.test(c) ? 0.8 : /[mw]/.test(c) ? 0.78 : /[ijlI.,'’1|]/.test(c) ? 0.3 : /[frt \-()]/.test(c) ? 0.34 : /[A-Z]/.test(c) ? 0.62 : /[0-9]/.test(c) ? 0.58 : c > "\u02ff" ? 1 : 0.52;
  return w;
};
const type = (weight: number, stretch = 88) => ({ fontFamily: "var(--font, system-ui, sans-serif)", fontWeight: weight, fontStretch: `${stretch}%`, fontVariantNumeric: "tabular-nums" });

function Denomination({ codes, at }: { codes: StampStation["codes"]; at: Corner }) {
  const right = at.endsWith("r"), low = at.startsWith("b");
  const block = (c: StampStation["codes"][number], x: number, y: number, h: number, size: number, w: number) => {
    const X = right ? 100 - x - w : x, Y = low ? 120 - y - h : y;
    const len = codeEms(c.code) * size;
    return (
      <g key={c.code}>
        <rect x={X - 1.4} y={Y - 1.4} width={w + 2.8} height={h + 2.8} fill="#fff" />
        <rect x={X} y={Y} width={w} height={h} fill={c.color} />
        <text x={X + (w - len) / 2} y={Y + h / 2 + size * 0.36} fontSize={size} textLength={len} lengthAdjust="spacingAndGlyphs" fill={light(c.color) > 0.4 ? "#12263f" : "#fff"} style={type(800)}>{c.code}</text>
      </g>
    );
  };
  const [first, ...rest] = codes;
  if (!first) return null;
  let x = 0;
  return (
    <>
      {rest.map((c) => { const w = codeEms(c.code) * 10.5 + 6; const el = block(c, x, 23.4, 13, 10.5, w); x += w + 1.4; return el; })}
      {block(first, 0, 0, 22, 19, codeEms(first.code) * 19 + 8)}
    </>
  );
}
const codeEms = (code: string) => { let w = 0; for (const c of code) w += /[0-9]/.test(c) ? 0.6 : /[MW]/.test(c) ? 0.8 : 0.64; return w; };

const MONTHS = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ");
const dateLines = (date?: string): string[] => {
  if (!date) return [];
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(date);
  if (m) return [`${+m[3]!} ${MONTHS[+m[2]! - 1]}`, m[1]!];
  const words = date.toUpperCase().split(/\s+/);
  return words.length > 1 ? [words.slice(0, -1).join(" "), words.at(-1)!] : words;
};

function Postmark({ uid, name, country, date, x, y, turn, bars }: { uid: string; name: string; country: string; date?: string; x: number; y: number; turn: number; bars: 1 | -1 }) {
  const top = name.toUpperCase(), low = country.toUpperCase();
  const R = 20.4, size = Math.min(6.6, 74 / (ems(top) * 1.12)), len = ems(top) * 1.12 * size;
  const lines = dateLines(date);
  return (
    <g className="stamp-postmark">
    <g id={`${uid}-m`} opacity={0.72} transform={`translate(${x} ${y}) rotate(${turn}) scale(.95)`} fill="none" stroke="var(--mark, #d3225a)">
      <defs>
        <path id={`${uid}-t`} d={`M${-R} 0A${R} ${R} 0 0 1 ${R} 0A${R} ${R} 0 0 1 ${-R} 0`} transform="rotate(-90)" />
        <path id={`${uid}-b`} d="M-24.6 0A24.6 24.6 0 0 0 24.600 0" />
      </defs>
      <circle r={28} strokeWidth={1.5} />
      <circle r={17.6} strokeWidth={0.9} />
      <g fill="var(--mark, #d3225a)" stroke="none" textAnchor="middle">
        <text fontSize={size} style={type(700)}>
          <textPath href={`#${uid}-t`} startOffset="50%" textLength={len}>{top}</textPath>
        </text>
        <text fontSize={4.8} style={type(650)}>
          <textPath href={`#${uid}-b`} startOffset="50%" textLength={ems(low) * 1.2 * 4.8}>{low}</textPath>
        </text>
        {lines.map((t, i) => {
          const s = Math.min(9, 29 / ems(t));
          return <text key={i} y={lines.length > 1 ? (i ? 9.4 : -0.6) : 3.2} fontSize={s} style={type(750)}>{t}</text>;
        })}
      </g>
      {[-15, -5, 5, 15].map((v) => {
        const from = Math.sqrt(28 * 28 - v * v) + 1.5;
        return <path key={v} strokeWidth={1.7} d={`M${bars * from} ${v}q${bars * 5}-4 ${bars * 10} 0t${bars * 10} 0t${bars * 10} 0t${bars * 10} 0t${bars * 10} 0t${bars * 10} 0`} />;
      })}
    </g>
    {/* second pull overprints, so the mark holds on dark ink and still soaks into light ink */}
    <use href={`#${uid}-m`} style={{ mixBlendMode: "multiply" }} />
    </g>
  );
}

/** One station, one stamp. Pure markup: safe in server components, same output every time. */
export function Stamp({ station, state, date, size = 120, caption = true, country = "Singapore" }: StampProps) {
  const art = stampArt(station.id);
  const cancelled = state === "cancelled";
  const m = motif(art.motif);
  const mirrored = !!art.flip && !m.fixed;
  const at = (mirrored ? m.at[0] + (m.at[1] === "l" ? "r" : "l") : m.at) as Corner;
  const h = caption ? TALL : SHORT;
  const uid = `stamp-${station.id}-${state}${caption ? "" : "-plain"}`;
  const seed = hash(station.id);
  const right = at.endsWith("l");
  const codes = station.codes.map((c) => c.code).join(", ");
  const nameSize = Math.min(10.5, 100 / ems(station.name));
  return (
    <svg
      viewBox={`0 0 ${WIDE} ${h}`}
      width={size}
      height={(size * h) / WIDE}
      role="img"
      aria-label={`${station.name}${codes ? `, ${codes}` : ""}. ${cancelled ? `Visited${date ? ` ${dateLines(date).join(" ")}` : ""}` : "Not visited"}`}
      data-state={state}
      style={{ display: "block", isolation: "isolate" }}
    >
      <path d={PAPER[h]} fill="#fff" stroke="#12263f" strokeOpacity={0.22} strokeWidth={0.5} />
      <svg x={FX} y={FY} width={100} height={120} viewBox="0 0 100 120">
        <Motif id={art.motif} inks={inksFor(art.inks, !cancelled)} variant={art.variant} flip={art.flip} />
        <Denomination codes={station.codes} at={at} />
      </svg>
      {caption && (
        <g fill="#12263f">
          <text x={FX} y={FY + 131.2} fontSize={nameSize} textLength={ems(station.name) * nameSize} lengthAdjust="spacingAndGlyphs" style={type(680)}>{station.name}</text>
          <text x={FX} y={FY + 138.8} fontSize={5.4} style={type(500, 100)}>{country}</text>
        </g>
      )}
      {cancelled && (
        <>
          <clipPath id={`${uid}-p`}><path d={PAPER[h]} /></clipPath>
          <g clipPath={`url(#${uid}-p)`}>
            <Postmark uid={uid} name={station.name} country={country} date={date} x={right ? 83 : 37} y={at.startsWith("t") ? 103 : 39} turn={(6 + (seed % 11)) * (seed & 16 ? 1 : -1)} bars={right ? 1 : -1} />
          </g>
        </>
      )}
    </svg>
  );
}
