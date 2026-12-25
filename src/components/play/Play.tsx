"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { isOpen, type Network } from "@/lib/network";
import { answerFor, MAX_GUESSES, puzzleNumber, readRecord, shareText, tally, type Clue, type PlayRecord } from "@/lib/puzzle";
import { useCity, useNow } from "@/state/city";
import { memory } from "@/state/store";
import { Icon } from "../icons";
import { Game, type GameState } from "./Game";
import css from "./play.module.css";

export function Play() {
  const { network, today } = useCity();
  const [practice, setPractice] = useState(false);
  if (!network || !today) return <><h1 className="display">Find the station</h1><p className="small muted" style={{ marginTop: 6 }}>Setting the board.</p></>;
  return practice ? <Practice network={network} today={today} leave={() => setPractice(false)} /> : <Daily network={network} today={today} practise={() => setPractice(true)} />;
}

function Daily({ network, today, practise }: { network: Network; today: string; practise: () => void }) {
  const { meta } = useCity();
  const key = `play:${meta.id}`;
  // The day being played. It only moves on by itself when nothing would be lost.
  const [date, setDate] = useState(today);
  const [record, setRecord] = useState<PlayRecord>(() => readRecord(memory.read(key, null)));
  const answer = useMemo(() => answerFor(network, date), [network, date]);
  const mine = record.game?.date === date ? record.game : undefined;
  const game: GameState = useMemo(() => ({ answer, date, guesses: mine?.guesses.filter((g) => network.station.has(g)) ?? [], clues: mine?.clues ?? 0 }), [answer, date, mine, network]);
  useEffect(() => { if (today !== date && !game.guesses.length) setDate(today); }, [today, date, game.guesses.length]);

  const save = useCallback((next: { guesses: string[]; clues: number }) => {
    // Read again first: another tab may have finished an older day.
    const old = readRecord(memory.read(key, null)), results = { ...old.results };
    if (next.guesses.at(-1) === answer) results[date] = next.guesses.length;
    else if (next.guesses.length >= MAX_GUESSES) results[date] = 0;
    const made: PlayRecord = { v: 1, game: { date, ...next }, results };
    memory.write(key, made); setRecord(made);
  }, [key, answer, date]);

  return (
    <Game key={date} game={game} network={network} title="Find the station" note={`No. ${puzzleNumber(date)}`}
      onGuess={(id) => save({ guesses: [...game.guesses, id], clues: game.clues })} onClue={() => save({ guesses: game.guesses, clues: game.clues + 1 })}>
      {(judged) => record.results[date] !== undefined && judged.length > 0
        ? <After judged={judged} date={date} today={today} clues={game.clues} results={record.results} next={() => setDate(today)} practise={practise} />
        : !judged.length && <p style={{ marginTop: 16 }} className="small muted">Six guesses, one puzzle a day, the same for everyone. <button className="linkish" onClick={practise}>Practise first</button></p>}
    </Game>
  );
}

function After({ judged, date, today, clues, results, next, practise }: { judged: Clue[]; date: string; today: string; clues: number; results: Record<string, number>; next: () => void; practise: () => void }) {
  const { meta } = useCity();
  const now = useNow(meta.timezone, 1000);
  const [said, setSaid] = useState("");
  const t = tally(results, today), most = Math.max(1, t.missed, ...t.spread), took = results[date];
  const share = async () => {
    const text = shareText(date, judged, clues, `${location.origin}/${meta.id}/play`);
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { try { await navigator.share({ text }); return; } catch (e) { if ((e as Error).name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(text); setSaid("Copied. No names in it."); } catch { setSaid("This browser would not let us copy."); }
  };
  const secs = now ? Math.max(0, Math.ceil((1440 - now.minutes) * 60)) : 0, two = (n: number) => String(n).padStart(2, "0");
  return (
    <>
      <div className={css.acts}>
        <button className="btn primary" onClick={share}><Icon.share />Share result</button>
        <button className="btn" onClick={practise}>Practise</button>
        <span className="small muted" role="status">{said}</span>
      </div>
      <section className="section">
        <h2 className="h2">{date === today ? "Next station" : "A new station is out"}</h2>
        {date === today
          ? <p className="num"><span className={css.clock}>{two(Math.floor(secs / 3600))}:{two(Math.floor(secs / 60) % 60)}:{two(secs % 60)}</span> <span className="small muted">until midnight in {meta.name}</span></p>
          : <p><button className="btn primary" onClick={next}>Play it</button></p>}
      </section>
      <section className="section">
        <h2 className="h2">Your record</h2>
        <p className="num">Solved {t.solved} of {t.played}. Streak {t.streak}, best {t.best}.</p>
        <ol className={css.spread} aria-label="How many guesses you took">
          {[...t.spread, t.missed].map((v, i) => {
            const miss = i === MAX_GUESSES;
            return <li key={i}><span>{miss ? "Missed" : `In ${i + 1}`}</span><span className={css.bar} data-now={(miss ? took === 0 : took === i + 1) ? "" : undefined}><i style={{ width: `${(v / most) * 80}%` }} />{v}</span></li>;
          })}
        </ol>
        <p className="source">Kept on this device only.</p>
      </section>
    </>
  );
}

function Practice({ network, today, leave }: { network: Network; today: string; leave: () => void }) {
  const draw = useCallback((not?: string): GameState => {
    const daily = answerFor(network, today), pool = network.stations.filter((x) => isOpen(x, today) && x.id !== not && x.id !== daily);
    return { answer: pool[Math.floor(Math.random() * pool.length)].id, date: today, guesses: [], clues: 0 };
  }, [network, today]);
  const [game, setGame] = useState(() => draw()), [shown, setShown] = useState(false);
  const over = shown || game.guesses.length >= MAX_GUESSES || game.guesses.at(-1) === game.answer;
  return (
    <Game key={game.answer} game={game} network={network} title="Practice" note="Does not count" ended={shown} giveUp={() => setShown(true)}
      onGuess={(id) => setGame((g) => ({ ...g, guesses: [...g.guesses, id] }))} onClue={() => setGame((g) => ({ ...g, clues: g.clues + 1 }))}>
      {() => over
        ? <div className={css.acts}><button className="btn primary" onClick={() => { setShown(false); setGame(draw(game.answer)); }}>Another station</button><button className="btn" onClick={leave}>Today's puzzle</button></div>
        : <p style={{ marginTop: 16 }} className="small muted">Random stations, as many as you like. <button className="linkish" onClick={leave}>Back to today's puzzle</button></p>}
    </Game>
  );
}
