"use client";
import { useId, useMemo, useRef, useState } from "react";
import { codesOf, isOpen, type Network } from "@/lib/network";
import { set } from "@/state/store";
import { Codes } from "../Codes";
import { Icon } from "../icons";

const plain = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, "");

/** Type a name or a code, choose with arrows and Enter. */
export function StationBox({ network, today, skip, label, onChoose, inputRef }: {
  network: Network; today: string; skip: Set<string>; label: string; onChoose: (id: string) => void; inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const [q, setQ] = useState(""), [open, setOpen] = useState(false), [at, setAt] = useState(0);
  const id = useId(), list = useRef<HTMLUListElement>(null);
  const index = useMemo(() => network.stations.filter((s) => isOpen(s, today)).map((s) => ({
    s, name: plain(s.name), words: s.name.toLowerCase().split(/[\s-]+/), other: Object.values(s.names).map((x) => plain(x ?? "")), codes: codesOf(network, s, today),
  })), [network, today]);
  const found = useMemo(() => {
    const k = plain(q);
    if (!k) return [];
    const rank = (x: (typeof index)[number]) => x.codes.some((c) => plain(c.code) === k) ? 0 : x.name.startsWith(k) ? 1 : x.words.some((w) => w.startsWith(k)) ? 2
      : x.codes.some((c) => plain(c.code).startsWith(k)) ? 3 : x.name.includes(k) || x.other.some((o) => o.includes(k)) ? 4 : 9;
    return index.filter((x) => !skip.has(x.s.id)).map((x) => ({ x, r: rank(x) })).filter((x) => x.r < 9).sort((a, b) => a.r - b.r || (a.x.name < b.x.name ? -1 : 1)).slice(0, 7).map((x) => x.x);
  }, [q, index, skip]);
  const show = open && q.trim() !== "";
  const choose = (sid: string) => { setQ(""); setOpen(false); setAt(0); if (innerWidth <= 860) set({ sheet: "half" }); onChoose(sid); };
  const move = (d: number) => { const n = found.length; if (!n) return; const to = (at + d + n) % n; setOpen(true); setAt(to); list.current?.children[to]?.scrollIntoView({ block: "nearest" }); };
  return (
    <div className="search" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <Icon.search />
      <input ref={inputRef} type="text" role="combobox" aria-label={label} placeholder="Station name or code" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go"
        aria-expanded={show && found.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={show && found[at] ? `${id}-${at}` : undefined} value={q}
        onFocus={() => { setOpen(true); if (innerWidth <= 860) set({ sheet: "full" }); }}
        onChange={(e) => { setQ(e.target.value); setAt(0); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "ArrowDown") move(1); else if (e.key === "ArrowUp") move(-1);
          else if (e.key === "Enter" && show && found[at]) choose(found[at].s.id);
          else if (e.key === "Escape" && show) setOpen(false);
          else return;
          e.preventDefault();
        }} />
      {show && found.length > 0 && (
        <ul className="results" role="listbox" id={`${id}-list`} aria-label="Stations" ref={list}>
          {found.map((x, i) => (
            <li key={x.s.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerMove={() => at !== i && setAt(i)} onPointerDown={(e) => e.preventDefault()} onClick={() => choose(x.s.id)}>
              <span>{x.s.name}</span><Codes codes={x.codes} />
            </li>
          ))}
        </ul>
      )}
      {show && !found.length && <div className="results small muted" style={{ padding: "12px 14px" }} role="status">{index.some((x) => skip.has(x.s.id) && x.name.startsWith(plain(q))) ? "You have guessed that one." : "No open station by that name."}</div>}
    </div>
  );
}
