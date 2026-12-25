"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { plate } from "@/engine/palette";
import { useAlbum } from "@/lib/album";
import { codesOf, openStops, type Network } from "@/lib/network";
import { CLOSENESS, judge, MAX_GUESSES, openedYear, redact, type Clue } from "@/lib/puzzle";
import type { Marks } from "@/state/store";
import { get, set } from "@/state/store";
import { useCity } from "@/state/city";
import { Stamp } from "@/stamps/Stamp";
import { Codes } from "../Codes";
import { engineRef } from "../MapStage";
import { StationBox } from "./StationBox";
import { useStory } from "./stories";
import { useDark } from "./useDark";
import css from "./play.module.css";

/** One hue, stepped by closeness. Index 0 is the answer; the far end sits nearest the ground colour. */
const RAMP = {
  day: ["#3a0519", "#740b33", "#aa164a", "#d8467a", "#e8879f", "#f2bccb"],
  night: ["#ffffff", "#ffc3d5", "#ff8fb0", "#d4608c", "#98497c", "#66476f"],
};
const s = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export type GameState = { answer: string; date: string; guesses: string[]; clues: number };

/** The board: map taps, the box, the list of guesses and the ending. Daily and practice share it. */
export function Game({ game, network, title, note, onGuess, onClue, giveUp, ended, children }: {
  game: GameState; network: Network; title: string; note?: string; onGuess: (id: string) => void; onClue: () => void;
  giveUp?: () => void; ended?: boolean; children?: (judged: Clue[]) => React.ReactNode;
}) {
  const { meta } = useCity();
  const { answer, date, guesses, clues } = game;
  const [ringed, setRinged] = useState<string>();
  const dark = useDark(), ramp = dark ? RAMP.night : RAMP.day;
  const box = useRef<HTMLInputElement>(null), heading = useRef<HTMLHeadingElement>(null);
  const judged = useMemo(() => guesses.map((g) => judge(network, g, answer, date)), [guesses, network, answer, date]);
  const won = guesses.at(-1) === answer, over = won || guesses.length >= MAX_GUESSES || !!ended;
  const guessed = useMemo(() => new Set(guesses), [guesses]);
  const target = network.station.get(answer)!;
  const story = useStory(meta.id, answer, over || clues > 1);
  const album = useAlbum();

  const start = useRef(over);
  useEffect(() => { if (over && !start.current) heading.current?.focus({ preventScroll: true }); start.current = over; }, [over]);
  useEffect(() => { setRinged(undefined); }, [guesses, answer]);
  // The whole network at the start, and again at the end to see every guess and the answer together.
  useEffect(() => { engineRef.current?.fit(); }, [answer, over]);

  useEffect(() => {
    const marks: Marks = new Map(judged.map((c) => [c.id, { color: ramp[c.bucket], label: c.bucket ? s(c.stops, "stop") : undefined }]));
    if (over) marks.set(answer, { color: ramp[0], label: "the answer" });
    const open = (id: string) => openStops(network.station.get(id)!, date).length > 0;
    set({
      marks, hideNames: !over, selected: over ? undefined : ringed,
      onPick: over ? undefined : (id) => { if (!guessed.has(id) && open(id)) setRinged(id); },
    });
  }, [judged, over, answer, ramp, ringed, guessed, network, date]);
  // Trains hide the smaller stations, so they wait outside until the game is left.
  useEffect(() => { const had = get().trains; set({ trains: false }); return () => set({ trains: had }); }, []);
  useEffect(() => () => set({ marks: undefined, hideNames: undefined, onPick: undefined, selected: undefined }), []);

  const left = MAX_GUESSES - guesses.length, last = judged.at(-1);
  const offer = !over && ((clues === 0 && guesses.length >= 2) || (clues === 1 && guesses.length >= 4));
  const stops = openStops(target, date);
  const plainClue = `${stops.length > 1 ? "Lines meet here" : "Only one line stops here"}, ${stops.every((x) => x.level === "underground") ? "underground" : stops.some((x) => x.level === "underground") ? "partly underground" : "above ground"}, with ${s(target.exits.length, "exit")}.`;
  const describe = (c: Clue) => c.bucket === 0 ? "This is the one."
    : `${CLOSENESS[c.bucket]}. ${c.changes ? s(c.changes, "change") : "No change"}. ${c.shared.length ? `Shares the ${c.shared.map((l) => network.line.get(l)!.short).join(" and ")} line` : "No shared line"}.`;

  return (
    <>
      <div className={css.top}>
        <h1 className="display">{title}</h1>
        <span className="small muted num">{over ? note : `${s(left, "guess", "guesses")} left`}</span>
      </div>
      {over ? (
        <section className={css.end} aria-label="Result">
          <div><Stamp station={{ id: target.id, name: target.name, codes: codesOf(network, target, date) }} state={album.has(answer) ? "cancelled" : "mint"} date={album.get(answer)?.date} size={128} /></div>
          <div>
            <h2 ref={heading} tabIndex={-1}>{won ? `${target.name}, in ${guesses.length}` : `It was ${target.name}`}</h2>
            <Codes codes={codesOf(network, target, date)} />
            {story?.hook && <p>{story.hook}</p>}
            <p className="small"><Link className="linkish" href={`/${meta.id}/${answer}`} scroll={false}>Open the station</Link></p>
          </div>
        </section>
      ) : (
        <>
          {!guesses.length && <p className={`${css.lead} small muted`}>One station is hiding. Guess, and see how far off you are. {dark ? "Brighter" : "Deeper"} pink is closer.</p>}
          <div className={css.ask}>
            <StationBox network={network} today={date} skip={guessed} label="Guess a station" onChoose={onGuess} inputRef={box} />
            <button className={ringed ? "btn primary" : "btn"} disabled={!ringed} onClick={() => { if (ringed) onGuess(ringed); }}>{ringed ? "Guess the ringed station" : "Or tap a station on the map"}</button>
          </div>
        </>
      )}

      {(clues > 0 || offer) && (
        <ul className={css.clues} aria-label="Clues">
          {clues > 0 && <li><b>Opened</b> in {openedYear(target, date)}.</li>}
          {clues > 1 && <li>{story === undefined ? "Looking it up." : story?.origin ? <><b>The name:</b> {over ? story.origin : redact(story.origin, target)}</> : plainClue}</li>}
          {offer && <li><button className="btn sm" onClick={onClue}>{clues === 0 ? "Clue: the year it opened" : "Clue: where the name comes from"}</button></li>}
        </ul>
      )}

      {children?.(judged)}

      {judged.length > 0 && (
        <ol className={css.guesses} aria-label="Your guesses, latest first" reversed>
          {judged.map((c, i) => {
            const st = network.station.get(c.id)!, color = ramp[c.bucket];
            return (
              <li key={c.id} className={`${css.guess} ${i === judged.length - 1 ? css.fresh : ""}`}>
                <span className={css.tile} style={plate(color)}><b>{c.stops}</b><span>{c.stops === 1 ? "stop" : "stops"}</span></span>
                <span>
                  <span className={css.name}>{st.name}<Codes codes={codesOf(network, st, date)} /></span>
                  <span className="small muted" style={{ display: "block" }}>{describe(c)}</span>
                </span>
                {c.bearing !== undefined && (
                  <span className={css.dir}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true" style={{ rotate: `${c.bearing}deg` }}><path d="M12 21V4M6 10l6-6 6 6" /></svg>
                    <span className="sr">Look </span>{c.compass}
                  </span>
                )}
              </li>
            );
          }).reverse()}
        </ol>
      )}
      {judged.length > 0 && <p className="source" style={{ marginTop: 10 }}>Stops and changes are counted along the way with the fewest stops. Arrows use real north, as on the Island view.</p>}
      {giveUp && !over && <p style={{ marginTop: 16 }}><button className="linkish small" onClick={giveUp}>Show the answer</button></p>}
      <p className="sr" role="status">{over ? (won ? `Found. ${target.name}, in ${guesses.length}.` : `Over. It was ${target.name}.`) : last ? `${network.station.get(last.id)!.name}: ${s(last.stops, "stop")} away, ${last.compass}. ${describe(last)} ${s(left, "guess", "guesses")} left.` : ""}</p>
    </>
  );
}
