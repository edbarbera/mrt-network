"use client";
import { useLayoutEffect, useRef, useState } from "react";
import type { Line, Plan, Way } from "@/lib/types";
import { isShut } from "@/lib/ways";
import { useCity } from "@/state/city";
import { useApp } from "@/state/store";
import { Codes } from "./Codes";
import { Icon } from "./icons";
import { openOverlay, Overlay } from "./Overlay";

type Inks = Record<string, Pick<Line, "short" | "color">>;
type Props = { station: string; name: string; plan: Plan; lines: Inks; ways: Way[] };
/** Exits closed today, for as long as the lists say. */
const useShut = (ways: Way[]) => { const { today } = useCity(); return ways.filter((w) => isShut(w, today)); };

export function MapButton({ station }: { station: string }) {
  return <button className="btn" onClick={() => openOverlay({ kind: "plan", station })}>Station map</button>;
}

/** The map on the station's page, small, and large with the floors in words when asked for. */
export function StationMap(p: Props) {
  const open = useApp((s) => s.over?.kind === "plan" && s.over.station === p.station);
  return (
    <section className="section">
      <h2 className="h2">Station map</h2>
      <button className="plan-open" aria-label={`Open the map of ${p.name} station`} onClick={() => openOverlay({ kind: "plan", station: p.station })}><Drawing {...p} /></button>
      <p className="source">Opens larger, with what is on each floor. Streets © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>.</p>
      {open && <Large {...p} />}
    </section>
  );
}

function Large(p: Props) {
  const [zoom, setZoom] = useState(1), pan = useRef<HTMLDivElement>(null), was = useRef(1);
  const shut = useShut(p.ways), free = p.plan.exits.filter((e) => e.stepFree && !shut.some((w) => w.code === e.code)).map((e) => e.code);
  // Zooming keeps the middle of the view where it is.
  useLayoutEffect(() => {
    const e = pan.current!, k = zoom / was.current; was.current = zoom;
    e.scrollLeft = (e.scrollLeft + e.clientWidth / 2) * k - e.clientWidth / 2; e.scrollTop = (e.scrollTop + e.clientHeight / 2) * k - e.clientHeight / 2;
  }, [zoom]);
  return (
    <Overlay title={`${p.name} station map`} by="North is up">
      <div className="plan-large">
        <div className="plan-view">
          <div className="plan-pan" ref={pan} tabIndex={0} role="group" aria-label="Map, scrolls when zoomed in"><div style={{ width: `calc(min(100%, 100dvh - 57px) * ${zoom})` }}><Drawing {...p} /></div></div>
          <div className="seg col">
            <button aria-label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom(Math.min(3, zoom * 1.5))}><Icon.plus /></button>
            <button aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom(Math.max(1, zoom / 1.5))}><Icon.minus /></button>
          </div>
        </div>
        <div className="plan-side stack">
          <h2 className="h2">Floors</h2>
          <Floors {...p} />
          {shut.map((w) => <p key={w.code} className="small"><b>Exit {w.code}:</b> {w.closed![0].toLowerCase() + w.closed!.slice(1)}.</p>)}
          {free.length > 0 && <p className="small"><b>Step-free {free.length === 1 ? "exit" : "exits"}: {free.join(", ")}.</b> As marked by OpenStreetMap volunteers, who have not checked every exit. Follow the signs on the day.</p>}
          <Sources />
        </div>
      </div>
    </Overlay>
  );
}

const Sources = () => <p className="source">Streets and buildings © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>. Exits from LTA. Platforms and floors from <a href="https://github.com/satviksinha/sg-mrt" target="_blank" rel="noreferrer">Satvik Sinha</a>&rsquo;s research. Not an official map: platform positions can be a few metres out.</p>;

/** Line names inside the words become the same coloured codes used everywhere else. */
function Floors({ plan, lines }: Props) {
  return (
    <ol className="rows floors">
      {plan.floors.map((f) => (
        <li key={f.level}><b>{f.level}</b><ul>{f.has.map((t) => <li key={t}>{t.split(/\b([A-Z]{3})\b/).map((x, i) => (i % 2 && lines[x] ? <Codes key={i} codes={[{ code: lines[x].short, color: lines[x].color }]} /> : x))}</li>)}</ul></li>
      ))}
    </ol>
  );
}

const WIDE = { small: 0.6, mid: 1.1, big: 1.5 };
function Drawing({ name, plan: p, lines, ways }: Props) {
  const shut = useShut(ways).map((w) => w.code);
  // One unit is the height of a letter: a 38th of the map, as the script that placed the names assumed.
  const h = p.half, u = h / 19, box = 0.95 * u;
  const step = [50, 100, 200].findLast((m) => m <= h * 0.6) ?? 50;
  return (
    <svg className="plan" viewBox={`${-h} ${-h} ${2 * h} ${2 * h}`} role="img" aria-label={`Plan of ${name} station and the streets around it, with exits ${p.exits.map((e) => e.code).join(", ")}`}>
      <path className="water" d={p.water} />
      {(["small", "mid", "big"] as const).map((k) => <path key={k} className="road" d={p.roads[k]} strokeWidth={WIDE[k] * u} />)}
      <path className="block" d={p.buildings} /><path className="shell" d={p.shell} />
      {Object.entries(p.tracks).map(([k, d]) => <path key={k} d={d} fill="none" stroke={lines[k]?.color} strokeWidth={0.18 * u} />)}
      {p.platforms.map((q, i) => <g key={i} transform={`translate(${q.x} ${q.y}) rotate(${q.turn})`}>{q.lines.map((l, k) => <rect key={l} x={-q.long / 2} y={-q.wide / 2 + (k * q.wide) / q.lines.length} width={q.long} height={q.wide / q.lines.length} fill={lines[l]?.color} />)}</g>)}
      {p.labels.map((l, i) => (
        <g key={i} className={l.kind} transform={`translate(${l.x} ${l.y}) rotate(${l.turn ?? 0})`} fontSize={l.kind === "stop" ? u : 0.95 * u} strokeWidth={0.35 * u}>
          {l.text.map((t, k) => <text key={k} y={(k - (l.text.length - 1) / 2) * 1.12 * u} dy=".35em">{t}</text>)}
        </g>
      ))}
      {p.exits.map((e) => <path key={e.code} className="leader" d={e.bx === undefined ? "" : `M${e.x} ${e.y}L${e.bx} ${e.by}`} strokeWidth={0.15 * u} />)}
      {p.exits.map((e) => <g key={e.code} className="exit" data-shut={shut.includes(e.code) || undefined} transform={`translate(${e.bx ?? e.x} ${e.by ?? e.y})`} fontSize={1.15 * u}><rect x={-box} y={-box} width={2 * box} height={2 * box} /><text dy=".35em">{e.code.replace("LRT ", "")}</text>{shut.includes(e.code) && <path d={`M${-box} ${box}L${box} ${-box}`} strokeWidth={0.22 * u} />}</g>)}
      <g className="scale" transform={`translate(${h - step - u} ${h - 0.8 * u})`} fontSize={0.95 * u} strokeWidth={0.35 * u}><path d={`M0 ${-0.4 * u}V0H${step}V${-0.4 * u}`} strokeWidth={0.14 * u} /><text x={step / 2} y={-0.5 * u}>{step} m</text></g>
    </svg>
  );
}
